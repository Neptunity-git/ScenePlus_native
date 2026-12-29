// PC で鳴っている音と、選んだマイクの音の、大きさを調べる（ADR 0055）。使う人が許していて、使うエフェクトが出ている間だけ聞く。
// 残すのは、大きさ・低い音・高い音の3つの数だけ。音そのものは、数にしたらすぐに捨てる。保存しないし、どこへも送らない。
use serde::Serialize;
use specta::Type;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use windows::core::{Error, Result, HRESULT, HSTRING};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::*;
use windows::Win32::System::SystemInformation::GetTickCount;

/// 大きさ・低い音・高い音。どれも 0〜1
pub type Levels = [f64; 3];
/// 調べて分かったこと。mic でなければ、PC で鳴っている音
pub enum Heard {
    Levels { mic: bool, levels: Levels },
    /// 聞けない理由。同じ理由は、1度だけ知らせる
    Trouble { mic: bool, text: String },
}

/// 使う人が許したか（PC の音・マイク）
static ALLOWED: [AtomicBool; 2] = [const { AtomicBool::new(false) }; 2];
/// 最後に「使う」と言ってきた時刻。透明な画面とパネルで、別々に覚える。0 なら使っていない
static ASKED: [[AtomicU32; 2]; 2] = [const { [const { AtomicU32::new(0) }; 2] }; 2];
/// 使う間は、1秒ごとに言い直してくる。これだけ途切れたら（ミリ秒）、聞くのをやめる
const SILENT: u32 = 3000;

/// 選んだマイクの番号。None なら、Windows でいつも使うことにしているマイク
static PICKED: Mutex<Option<String>> = Mutex::new(None);
/// 選んだマイクが、つながっていない（Windows の「見つかりません」と同じ番号）
const NOT_FOUND: HRESULT = HRESULT(0x80070490u32 as i32);

pub fn choose(mic: Option<String>) {
    *PICKED.lock().unwrap() = mic;
}
fn picked(mic: bool) -> Option<String> {
    if mic { PICKED.lock().unwrap().clone() } else { None }
}
/// つながっているマイク
#[derive(Serialize, Type, Clone, Debug)]
pub struct Mic {
    pub id: String,
    pub name: String,
    /// Windows でいつも使うことにしているもの
    pub usual: bool,
}
/// つながっているマイクの一覧。名前を調べるだけで、音は聞かない
pub fn mics() -> std::result::Result<Vec<Mic>, String> {
    let look = || unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let list: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let usual = list.GetDefaultAudioEndpoint(eCapture, eConsole).and_then(|d| id_of(&d)).unwrap_or_default();
        let all = list.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)?;
        let mut out = vec![];
        for i in 0..all.GetCount()? {
            let device = all.Item(i)?;
            let id = id_of(&device)?;
            let name = device.OpenPropertyStore(STGM_READ).and_then(|s| s.GetValue(&PKEY_Device_FriendlyName)).map(|v| v.to_string()).unwrap_or_default();
            out.push(Mic { usual: id == usual, name: if name.is_empty() { format!("マイク {}", i + 1) } else { name }, id });
        }
        Ok::<_, Error>(out)
    };
    look().map_err(|e| format!("マイクの一覧を読めません（{:08X}）", e.code().0))
}

pub fn allow(pc: bool, mic: bool) {
    ALLOWED[0].store(pc, Relaxed);
    ALLOWED[1].store(mic, Relaxed);
}
/// panel：言ってきたのがパネルか（違えば、透明な画面）
pub fn want(panel: bool, pc: bool, mic: bool) {
    let now = unsafe { GetTickCount() }.max(1);
    for (at, on) in ASKED[panel as usize].iter().zip([pc, mic]) {
        at.store(if on { now } else { 0 }, Relaxed);
    }
}
fn wanted(mic: bool) -> bool {
    let now = unsafe { GetTickCount() };
    ALLOWED[mic as usize].load(Relaxed)
        && ASKED.iter().any(|who| {
            let at = who[mic as usize].load(Relaxed);
            at != 0 && now.wrapping_sub(at) <= SILENT
        })
}

/// 1つの高さの音の、いまの大きさ。音量のつまみがどこにあっても同じように動くように、最近のいちばん大きい音を 1 とする
struct Band {
    now: f32,
    top: f32,
    /// いちばん静かなときの大きさ（マイクだけ）。部屋の雑音とみる
    calm: f32,
    /// 聞き始めてからの秒
    age: f32,
}
impl Band {
    /// floor より小さい音は、雑音とみて、大きく見せない。
    /// room：マイク。声の大きさは、マイクによって10倍以上違う。静かな部屋なら、その分だけ、小さい声でも動くようにする
    fn step(&mut self, power: f32, floor: f32, room: bool, dt: f32) -> f64 {
        // 鳴ったらすぐに上がり、止んだら、ゆっくり下がる
        let slow = if power > self.now { 0.008 } else { 0.14 };
        self.now += (power - self.now) * (1.0 - (-dt / slow).exp());
        let (mut quiet, mut floor) = (0.0, floor);
        if room {
            // 静かになればすぐに下がり、うるさくなったときは、ゆっくり上がる（話し続けている声を、雑音とみない）
            self.age += dt;
            self.calm = if self.now < self.calm || self.age < 0.2 { self.now } else { self.calm + (self.now - self.calm) * (1.0 - (-dt / 20.0).exp()) };
            quiet = (self.calm * 1.5).min(floor * 0.5);
            floor = (self.calm * 5.0).clamp(floor * 0.1, floor);
        }
        self.top = (self.top * (-dt / 12.0).exp()).max(self.now).max(floor);
        let v = ((self.now - quiet).max(0.0) / (self.top - quiet).max(1e-6)) as f64;
        v * v // 強い所と弱い所の差を、見て分かるようにする
    }
}
/// 音の波を受け取って、3つの数にする
struct Ear {
    rate: f32,
    /// マイク（部屋の雑音がある）
    room: bool,
    /// 低い音だけを通す計算と、低い音を除く計算の、途中の値
    low: [f32; 2],
    dull: [f32; 2],
    sums: [f32; 3],
    count: u32,
    bands: [Band; 3],
    levels: Levels,
}
impl Ear {
    /// 低い音：ドラムやベース / 高い音：シンバルや「さ行」の声（1秒にゆれる回数）
    const LOW: f32 = 150.0;
    const HIGH: f32 = 3500.0;
    /// 部屋の雑音の大きさ
    const NOISE: [f32; 3] = [0.02, 0.012, 0.004];
    /// 音ぜんたいの大きさの、これだけより小さければ、低い音・高い音は鳴っていないとみる
    const SHARE: [f32; 3] = [0.0, 0.12, 0.04];
    fn new(rate: u32, room: bool) -> Self {
        let band = |top: f32| Band { now: 0.0, top: if room { top * 0.1 } else { top }, calm: 0.0, age: 0.0 };
        Self { rate: rate.max(8000) as f32, room, low: [0.0; 2], dull: [0.0; 2], sums: [0.0; 3], count: 0, bands: Self::NOISE.map(band), levels: [0.0; 3] }
    }
    fn hear(&mut self, x: f32) {
        let x = if x.is_finite() { x.clamp(-4.0, 4.0) } else { 0.0 };
        // 1つ前の値に少しずつ近づけると、速いゆれだけが消える。2回くり返して、しっかり分ける
        let ease = |hz: f32| 1.0 - (-std::f32::consts::TAU * hz / self.rate).exp();
        let (slow, fast) = (ease(Self::LOW), ease(Self::HIGH));
        self.low[0] += (x - self.low[0]) * slow;
        self.low[1] += (self.low[0] - self.low[1]) * slow;
        self.dull[0] += (x - self.dull[0]) * fast;
        let sharp = x - self.dull[0];
        self.dull[1] += (sharp - self.dull[1]) * fast;
        for (sum, v) in self.sums.iter_mut().zip([x, self.low[1], sharp - self.dull[1]]) {
            *sum += v * v;
        }
        self.count += 1;
        let block = self.rate / 100.0; // 1/100 秒ごとに、数を出す
        if self.count as f32 >= block {
            for i in 0..3 {
                let floor = Self::NOISE[i].max(self.bands[0].top * Self::SHARE[i]);
                self.levels[i] = self.bands[i].step((self.sums[i] / self.count as f32).sqrt(), floor, self.room, self.count as f32 / self.rate);
            }
            (self.sums, self.count) = ([0.0; 3], 0);
        }
    }
    /// 何も鳴っていない間は、波が届かない。その分を、静かな波で進める
    fn rest(&mut self, seconds: f32) {
        for _ in 0..(self.rate * seconds.min(0.5)) as u32 {
            self.hear(0.0);
        }
    }
}

/// 波の並び方
#[derive(Clone, Copy)]
struct Shape {
    channels: usize,
    rate: u32,
    bits: u16,
    float: bool,
}
/// Windows から受け取った形を読む
unsafe fn shape_of(f: *const WAVEFORMATEX) -> Shape {
    let w = f.read_unaligned();
    let (tag, extra) = (w.wFormatTag, w.cbSize);
    // 0xFFFE は「くわしくは、あとに書いてある」。24 バイトめからの番号が、3 なら小数、1 なら整数
    let kind = if tag == 0xFFFE && extra >= 22 { (f as *const u8).add(24).cast::<u32>().read_unaligned() } else { tag as u32 };
    Shape { channels: w.nChannels.max(1) as usize, rate: w.nSamplesPerSec, bits: w.wBitsPerSample, float: kind == 3 }
}
/// 左右などを1つにまとめながら、ear に聞かせる
unsafe fn read(ear: &mut Ear, data: *const u8, frames: u32, s: Shape) {
    let step = s.bits as usize / 8;
    for i in 0..frames as usize {
        let mut sum = 0.0;
        for c in 0..s.channels {
            let p = data.add((i * s.channels + c) * step);
            sum += match (s.float, s.bits) {
                (true, 32) => p.cast::<f32>().read_unaligned(),
                (false, 16) => p.cast::<i16>().read_unaligned() as f32 / 32768.0,
                (false, 32) => p.cast::<i32>().read_unaligned() as f32 / 2147483648.0,
                _ => 0.0,
            };
        }
        ear.hear(sum / s.channels as f32);
    }
}
unsafe fn id_of(device: &IMMDevice) -> Result<String> {
    let p = device.GetId()?;
    let id = p.to_string().unwrap_or_default();
    CoTaskMemFree(Some(p.0 as _));
    Ok(id)
}
/// 使われている間、聞き続ける。使われなくなるか、いつものスピーカーやマイクが替わるか、別のマイクを選んだら戻る
unsafe fn listen(mic: bool, tell: &impl Fn(Heard)) -> Result<()> {
    let list: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let usual = || list.GetDefaultAudioEndpoint(if mic { eCapture } else { eRender }, eConsole);
    let pick = picked(mic);
    let device = match &pick {
        // 選んだマイクが無いときに、だまって別のマイクを聞くことはしない
        Some(id) => list.GetDevice(&HSTRING::from(id.as_str())).ok().filter(|d| d.GetState().is_ok_and(|s| s == DEVICE_STATE_ACTIVE)).ok_or_else(|| Error::from(NOT_FOUND))?,
        None => usual()?,
    };
    let id = id_of(&device)?;
    let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
    let format = client.GetMixFormat()?;
    let shape = shape_of(format);
    // スピーカーに LOOPBACK を付けると、そこで鳴っている音を受け取れる
    let made = client.Initialize(AUDCLNT_SHAREMODE_SHARED, if mic { 0 } else { AUDCLNT_STREAMFLAGS_LOOPBACK }, 2_000_000, 0, format, None);
    CoTaskMemFree(Some(format as _));
    made?;
    let capture: IAudioCaptureClient = client.GetService()?;
    client.Start()?;
    let (mut ear, mut told, mut heard_at, mut looked_at) = (Ear::new(shape.rate, mic), [-1.0; 3], Instant::now(), Instant::now());
    while wanted(mic) && picked(mic) == pick {
        std::thread::sleep(Duration::from_millis(8));
        while capture.GetNextPacketSize()? > 0 {
            let (mut data, mut frames, mut flags) = (std::ptr::null_mut(), 0, 0);
            capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
            if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 {
                ear.rest(frames as f32 / ear.rate);
            } else {
                read(&mut ear, data, frames, shape);
            }
            capture.ReleaseBuffer(frames)?;
            heard_at = Instant::now();
        }
        let quiet = heard_at.elapsed();
        if quiet > Duration::from_millis(40) {
            ear.rest(quiet.as_secs_f32());
            heard_at = Instant::now();
        }
        // 目に見えない小さな違いは、知らせない
        let levels = ear.levels.map(|v| (v * 1000.0).round() / 1000.0);
        if levels != told {
            tell(Heard::Levels { mic, levels });
            told = levels;
        }
        if looked_at.elapsed() > Duration::from_secs(1) {
            looked_at = Instant::now();
            if pick.is_none() && id_of(&usual()?)? != id {
                break;
            }
        }
    }
    let _ = client.Stop();
    Ok(())
}
/// 聞けない理由を、次にすることが分かる文にする
fn why(mic: bool, e: &Error) -> String {
    let what = if mic { "マイク" } else { "PC で鳴っている音" };
    match e.code() {
        HRESULT(c) if c == 0x80070005u32 as i32 => format!("{what}を聞けません。Windows の設定の「プライバシーとセキュリティ」→「マイク」で、デスクトップ アプリに許してください"),
        NOT_FOUND if picked(mic).is_some() => "選んだマイクが見つかりません。つなぐか、設定で、別のマイクを選んでください".into(),
        NOT_FOUND => format!("{}が見つかりません。つないであるか、Windows の設定の「サウンド」を見てください", if mic { "マイク" } else { "スピーカー（音の出口）" }),
        c if c == AUDCLNT_E_DEVICE_IN_USE => format!("{what}を聞けません。ほかのアプリが、ひとりじめしています"),
        c => format!("{what}を聞けません（{:08X}）", c.0),
    }
}
/// 待ち始める。聞くのは、使われている間だけ
pub fn start(tell: impl Fn(Heard) + Clone + Send + 'static) {
    for mic in [false, true] {
        let tell = tell.clone();
        std::thread::spawn(move || {
            let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
            let (mut said, mut pick) = (String::new(), None);
            loop {
                std::thread::sleep(Duration::from_millis(40));
                if !wanted(mic) {
                    said.clear();
                    continue;
                }
                let now = picked(mic);
                if pick != now {
                    pick = now;
                    said.clear();
                }
                let got = unsafe { listen(mic, &tell) };
                tell(Heard::Levels { mic, levels: [0.0; 3] });
                let Err(e) = got else { continue };
                // 使っている間にスピーカーを抜いたときなどは、すぐにつなぎ直せる。だめなときだけ、わけを知らせる
                let text = why(mic, &e);
                if e.code() != AUDCLNT_E_DEVICE_INVALIDATED && said != text {
                    tell(Heard::Trouble { mic, text: text.clone() });
                    said = text;
                }
                std::thread::sleep(Duration::from_millis(700));
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const RATE: u32 = 48000;
    /// 高さ hz、大きさ size の音を、seconds 秒聞かせたあとの3つの数
    fn after(ear: &mut Ear, hz: f32, size: f32, seconds: f32) -> Levels {
        for i in 0..(RATE as f32 * seconds) as u32 {
            ear.hear((i as f32 / RATE as f32 * hz * std::f32::consts::TAU).sin() * size);
        }
        ear.levels
    }
    #[test]
    fn low_and_high_sounds_are_told_apart() {
        let [loud, low, high] = after(&mut Ear::new(RATE, false), 60.0, 0.3, 0.5);
        assert!(loud > 0.9 && low > 0.9 && high < 0.1, "低い音 {loud} {low} {high}");
        let [loud, low, high] = after(&mut Ear::new(RATE, false), 9000.0, 0.3, 0.5);
        assert!(loud > 0.9 && low < 0.1 && high > 0.9, "高い音 {loud} {low} {high}");
    }
    #[test]
    fn the_volume_knob_does_not_matter() {
        let hit = |size| {
            let mut e = Ear::new(RATE, false);
            after(&mut e, 60.0, size, 0.3);
            after(&mut e, 60.0, size * 0.5, 0.6)[1]
        };
        let (big, small) = (hit(0.8), hit(0.1));
        assert!((big - small).abs() < 0.02 && (0.15..0.4).contains(&big), "半分の大きさの音は、音量によらず同じ数になる {big} {small}");
    }
    /// 静かな声が出るマイクでも、大きい声のマイクと同じように動く。部屋の雑音だけなら、動かない
    #[test]
    fn a_quiet_microphone_works_too() {
        for size in [0.006, 0.05, 0.4] {
            let mut e = Ear::new(RATE, true);
            let hum = |e: &mut Ear, seconds| after(e, 300.0, size * 0.04, seconds)[0];
            assert!(hum(&mut e, 3.0) < 0.1, "雑音だけ {size} {:?}", e.levels);
            let voice = after(&mut e, 300.0, size, 0.3)[0];
            assert!(voice > 0.7, "声 {size} {voice}");
            assert!(hum(&mut e, 1.5) < 0.1, "話し終えた {size} {:?}", e.levels);
        }
    }
    #[test]
    fn a_long_voice_is_not_taken_for_noise() {
        let mut e = Ear::new(RATE, true);
        after(&mut e, 300.0, 0.0005, 1.0);
        for _ in 0..20 {
            // 話している声は、強くなったり弱くなったりする
            assert!(after(&mut e, 300.0, 0.05, 0.4)[0] > 0.6, "{:?}", e.levels);
            after(&mut e, 300.0, 0.01, 0.15);
        }
    }
    #[test]
    fn silence_falls_back_to_zero() {
        let mut e = Ear::new(RATE, false);
        after(&mut e, 60.0, 0.5, 0.3);
        e.rest(0.1);
        assert!(e.levels[0] > 0.02, "すぐには消えない {:?}", e.levels);
        (0..4).for_each(|_| e.rest(0.5));
        assert!(e.levels.iter().all(|v| *v < 0.001), "{:?}", e.levels);
        let noise = after(&mut Ear::new(RATE, false), 300.0, 0.002, 1.0);
        assert!(noise.iter().all(|v| *v < 0.05), "部屋の雑音では動かない {noise:?}");
    }
    #[test]
    fn listens_only_when_allowed_and_used() {
        assert!(!wanted(false));
        want(false, true, false);
        assert!(!wanted(false), "許していない");
        allow(true, false);
        assert!(wanted(false) && !wanted(true));
        want(true, false, true);
        assert!(wanted(false) && !wanted(true), "マイクは許していない");
        want(false, false, false);
        assert!(!wanted(false));
        want(true, false, false);
        allow(false, false);
    }
    #[test]
    fn reads_every_shape_of_wave() {
        let level = |bytes: Vec<u8>, bits, float| {
            let (mut e, s) = (Ear::new(RATE, false), Shape { channels: 2, rate: RATE, bits, float });
            unsafe { read(&mut e, bytes.as_ptr(), (bytes.len() / (bits as usize / 8) / 2) as u32, s) };
            e.levels[0]
        };
        let wave: Vec<f32> = (0..9600).map(|i| ((i / 2) as f32 * 0.05).sin() * 0.5).collect();
        let float = level(wave.iter().flat_map(|v| v.to_le_bytes()).collect(), 32, true);
        let short = level(wave.iter().flat_map(|v| ((v * 32767.0) as i16).to_le_bytes()).collect(), 16, false);
        assert!(float > 0.9 && (float - short).abs() < 0.01, "{float} {short}");
    }
    /// マイクの名前だけを並べる。音は聞かない。手元でだけ：cargo test the_real_list -- --ignored --nocapture
    #[test]
    #[ignore]
    fn the_real_list() {
        let list = mics().unwrap();
        println!("{list:#?}");
        assert!(list.iter().all(|m| !m.name.is_empty()) && list.iter().filter(|m| m.usual).count() == 1);
    }
    /// 本物のスピーカーにつないで、3秒聞く。手元でだけ：cargo test the_real_speaker -- --ignored --nocapture
    #[test]
    #[ignore]
    fn the_real_speaker() {
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        allow(true, false);
        want(false, true, false);
        let (n, top) = (std::cell::Cell::new(0), std::cell::Cell::new([0.0f64; 3]));
        let got = unsafe {
            listen(false, &|h| {
                if let Heard::Levels { levels, .. } = h {
                    n.set(n.get() + 1);
                    let t = top.get();
                    top.set([0, 1, 2].map(|i| t[i].max(levels[i])));
                }
            })
        };
        println!("{got:?}・{} 回・いちばん大きい数 {:?}", n.get(), top.get());
        got.unwrap();
    }
}
