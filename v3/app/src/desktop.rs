// 画面の絵を撮り続けて、エフェクトの小窓に渡す（ADR 0058）。使うエフェクトが出ている間だけ撮る。保存も送信もしない。
// 渡し方：小窓と同じメモリを見る（WebView2 の SharedBuffer）。撮った絵をそこへ直に書き、「何枚めを書いたか」だけを知らせる。
// 自分のエフェクトが写り込まないように、撮っている間は、透明な画面を「撮影から除く」（ADR 0017 判断1）
use crate::fit;
use std::cell::RefCell;
use std::sync::atomic::{fence, AtomicBool, AtomicU32, Ordering::Relaxed, Ordering::Release};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::time::Duration;
use tauri::AppHandle;
use webview2_com::Microsoft::Web::WebView2::Win32::*;
use webview2_com::{take_pwstr, FrameCreatedEventHandler};
use windows::core::{Interface, Result, HSTRING, PWSTR};
use windows::Foundation::TypedEventHandler;
use windows::Graphics::Capture::{Direct3D11CaptureFramePool, GraphicsCaptureItem};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dwm::DwmFlush;
use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_R8G8B8A8_UNORM, DXGI_SAMPLE_DESC};
use windows::Win32::Graphics::Dxgi::IDXGIDevice;
use windows::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTOPRIMARY};
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
use windows::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::WinRT::Direct3D11::{CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE};

static WANT: AtomicBool = AtomicBool::new(false);
static ASKED_AT: AtomicU32 = AtomicU32::new(0);
/// 透明な画面は、使う間、1秒ごとに言い直してくる。これだけ途切れたら（ミリ秒）、撮るのをやめる
const SILENT: u32 = 3000;
/// 使わなくなってから、やめるまで（ミリ秒）。続けて叩いたときに、撮り始めを待たせない
const LINGER: u32 = 2000;

/// 出ているエフェクトが、画面の絵を使うか
pub fn want(on: bool) {
    let was = WANT.swap(on, Relaxed);
    if on || was {
        ASKED_AT.store(unsafe { GetTickCount() }, Relaxed);
    }
}
fn wanted() -> bool {
    let ago = unsafe { GetTickCount() }.wrapping_sub(ASKED_AT.load(Relaxed));
    ASKED_AT.load(Relaxed) != 0 && ago <= if WANT.load(Relaxed) { SILENT } else { LINGER }
}

/// 透明な画面の側。画面のスレッドでだけ触る
#[derive(Default)]
struct View {
    env: Option<ICoreWebView2Environment12>,
    boxes: Option<ICoreWebView2Frame4>,
    shared: Option<ICoreWebView2SharedBuffer>,
}
thread_local! {
    static VIEW: RefCell<View> = RefCell::default();
}
/// 透明な画面の中の、箱の小窓を見つけておく。WebView2 が古くてできないときは、画面の絵が届かないだけ
pub fn attach(w: &tauri::webview::PlatformWebview) -> Result<()> {
    unsafe {
        let env = w.environment().cast()?;
        let view: ICoreWebView2_4 = w.controller().CoreWebView2()?.cast()?;
        VIEW.with_borrow_mut(|v| v.env = Some(env));
        let found = FrameCreatedEventHandler::create(Box::new(|_, a| {
            let Some(a) = a else { return Ok(()) };
            let (f, mut s) = (a.Frame()?, PWSTR::null());
            f.Name(&mut s)?;
            // 名前は、小窓を作る側（engine/stage.ts）が付ける。HTML のエフェクトの小窓には、渡さない
            if take_pwstr(s) == "boxes" {
                let f = f.cast()?;
                VIEW.with_borrow_mut(|v| v.boxes = Some(f));
            }
            Ok(())
        }));
        view.add_FrameCreated(&found, &mut 0)
    }
}

/// 絵の置き場所の数。書いている途中のものを、読まれないように
const SLOTS: usize = 3;
/// 先頭に「何枚めを書いたか」を置く
const HEAD: usize = 64;
struct Room {
    at: *mut u8,
    pitch: usize,
    height: usize,
    count: u32,
}
impl Room {
    /// 同じメモリを、小窓に渡す
    fn open(app: &AppHandle, width: usize, height: usize) -> Option<Self> {
        let (to, from) = channel();
        let _ = app.run_on_main_thread(move || {
            let made = VIEW.with_borrow_mut(|v| -> Result<usize> {
                let (Some(env), Some(boxes)) = (&v.env, &v.boxes) else { return Err(E_NOINTERFACE.into()) };
                unsafe {
                    let shared = env.CreateSharedBuffer((HEAD + SLOTS * width * height * 4) as u64)?;
                    let mut at = std::ptr::null_mut();
                    shared.Buffer(&mut at)?;
                    boxes.PostSharedBufferToScript(&shared, COREWEBVIEW2_SHARED_BUFFER_ACCESS_READ_ONLY, &HSTRING::from(format!(r#"{{"width":{width},"height":{height}}}"#)))?;
                    v.shared = Some(shared);
                    Ok(at as usize)
                }
            });
            let _ = to.send(made);
        });
        let at = from.recv_timeout(Duration::from_secs(2)).ok()?.ok()?;
        Some(Self { at: at as *mut u8, pitch: width * 4, height, count: 0 })
    }
    /// 1枚書いて、知らせる。上下は逆にする（WebGL の向き）。at は、画面に出た時刻
    fn put(&mut self, app: &AppHandle, from: *const u8, step: usize, at: f64) {
        self.count = self.count.wrapping_add(1);
        unsafe {
            let slot = self.at.add(HEAD + self.count as usize % SLOTS * self.pitch * self.height);
            for y in 0..self.height {
                std::ptr::copy_nonoverlapping(from.add(y * step), slot.add((self.height - 1 - y) * self.pitch), self.pitch);
            }
            fence(Release);
            (self.at as *mut u32).write_volatile(self.count);
        }
        say(app, format!("{} {at}", self.count));
    }
}
fn say(app: &AppHandle, text: String) {
    let _ = app.run_on_main_thread(move || {
        VIEW.with_borrow(|v| v.boxes.as_ref().map(|b| unsafe { b.PostWebMessageAsString(&HSTRING::from(text)) }));
    });
}
/// 終わるときに、メモリを返して、録画にも映るように戻す
struct Closing<'a>(&'a AppHandle, HWND);
impl Drop for Closing<'_> {
    fn drop(&mut self) {
        say(self.0, "end".into());
        let _ = self.0.run_on_main_thread(|| {
            if let Some(s) = VIEW.with_borrow_mut(|v| v.shared.take()) {
                let _ = unsafe { s.Close() };
            }
        });
        let _ = unsafe { SetWindowDisplayAffinity(self.1, WDA_NONE) };
    }
}

struct Gpu {
    device: ID3D11Device,
    pen: ID3D11DeviceContext,
    winrt: IDirect3DDevice,
}
impl Gpu {
    fn open() -> Result<Self> {
        unsafe {
            let (mut device, mut pen) = (None, None);
            D3D11CreateDevice(None, D3D_DRIVER_TYPE_HARDWARE, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT, None, D3D11_SDK_VERSION, Some(&mut device), None, Some(&mut pen))?;
            let (device, pen) = (device.unwrap(), pen.unwrap());
            let winrt = CreateDirect3D11DeviceFromDXGIDevice(&device.cast::<IDXGIDevice>()?)?.cast()?;
            Ok(Self { device, pen, winrt })
        }
    }
    /// CPU から読める絵
    fn paper(&self, width: u32, height: u32) -> Result<ID3D11Texture2D> {
        let how = D3D11_TEXTURE2D_DESC { Width: width, Height: height, MipLevels: 1, ArraySize: 1, Format: DXGI_FORMAT_R8G8B8A8_UNORM, SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_STAGING, CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32, ..Default::default() };
        let mut t = None;
        unsafe { self.device.CreateTexture2D(&how, None, Some(&mut t))? };
        Ok(t.unwrap())
    }
}
/// 画面に出た時刻（100ナノ秒の目盛り。QPC と同じ数え方）を、1970年からのミリ秒にする
fn when(ticks: i64) -> f64 {
    let (mut now, mut per) = (0, 0);
    unsafe {
        let _ = QueryPerformanceCounter(&mut now);
        let _ = QueryPerformanceFrequency(&mut per);
    }
    crate::now_ms() - (now as f64 / per as f64 * 1000.0 - ticks as f64 / 10_000.0)
}
/// 撮り続ける。いらなくなったか、画面の大きさや、出す画面が変わったら戻る
fn shoot(app: &AppHandle, gpu: &Gpu) -> Result<()> {
    unsafe {
        let window = fit::window();
        SetWindowDisplayAffinity(window, WDA_EXCLUDEFROMCAPTURE)?;
        let _closing = Closing(app, window);
        let _ = DwmFlush(); // 除いた画面が、1回描かれるのを待つ
        let monitor = MonitorFromWindow(window, MONITOR_DEFAULTTOPRIMARY);
        let item: GraphicsCaptureItem = windows::core::factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?.CreateForMonitor(monitor)?;
        let size = item.Size()?;
        let (width, height) = (size.Width as usize, size.Height as usize);
        let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(&gpu.winrt, DirectXPixelFormat::R8G8B8A8UIntNormalized, 2, size)?;
        let (come, came) = channel();
        pool.FrameArrived(&TypedEventHandler::new(move |_, _| {
            let _ = come.send(());
            Ok(())
        }))?;
        let session = pool.CreateCaptureSession(&item)?;
        let _ = session.SetIsCursorCaptureEnabled(false); // 本物のカーソルは、エフェクトの上に見えている
        let _ = session.SetIsBorderRequired(false); // Windows 10 では、黄色い枠が付いたままになる
        let (paper, mut room) = (gpu.paper(size.Width as u32, size.Height as u32)?, Room::open(app, width, height).ok_or(E_FAIL)?);
        session.StartCapture()?;
        while wanted() && MonitorFromWindow(window, MONITOR_DEFAULTTOPRIMARY) == monitor {
            match came.recv_timeout(Duration::from_millis(200)) {
                Err(RecvTimeoutError::Timeout) => continue, // 画面が変わらなければ、届かない
                Err(_) => break,
                Ok(()) => {}
            }
            // たまっていたら、いちばん新しいものだけ
            let mut newest = None;
            while let Ok(f) = pool.TryGetNextFrame() {
                newest = Some(f);
            }
            let Some(f) = newest else { continue };
            if f.ContentSize()? != size {
                break;
            }
            let picture: ID3D11Texture2D = f.Surface()?.cast::<IDirect3DDxgiInterfaceAccess>()?.GetInterface()?;
            gpu.pen.CopyResource(&paper, &picture);
            let mut m = D3D11_MAPPED_SUBRESOURCE::default();
            gpu.pen.Map(&paper, 0, D3D11_MAP_READ, 0, Some(&mut m))?;
            room.put(app, m.pData as _, m.RowPitch as usize, when(f.SystemRelativeTime()?.Duration));
            gpu.pen.Unmap(&paper, 0);
        }
        let _ = session.Close();
        let _ = pool.Close();
        Ok(())
    }
}
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let mut gpu = None;
        loop {
            std::thread::sleep(Duration::from_millis(8));
            if !wanted() {
                continue;
            }
            if gpu.is_none() {
                gpu = Gpu::open().ok();
            }
            let failed = match &gpu {
                Some(g) => shoot(&app, g).err(),
                None => Some(E_FAIL.into()),
            };
            if let Some(e) = failed {
                eprintln!("画面の絵を撮れません（{e}）");
                gpu = None; // GPU が作り直された（ドライバーの更新など）かもしれない
                std::thread::sleep(Duration::from_millis(500));
            }
        }
    });
}
