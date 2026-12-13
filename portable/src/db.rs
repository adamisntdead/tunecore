use serde_json::{json, Value};
pub type Res<T> = Result<T, &'static str>;
pub struct Reader<'a>(pub &'a [u8]);
impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Res<&'a [u8]> {
        let (a, b) = self.0.split_at_checked(n).ok_or("truncated")?;
        self.0 = b;
        Ok(a)
    }
    fn u(&mut self) -> Res<usize> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()) as usize)
    }
    fn short(&mut self) -> Res<usize> {
        Ok(u16::from_le_bytes(self.take(2)?.try_into().unwrap()) as usize)
    }
    fn text(&mut self) -> Res<String> {
        let n = self.short()?;
        std::str::from_utf8(self.take(n)?)
            .map(String::from)
            .map_err(|_| "utf8")
    }
    fn header(&mut self, tag: &[u8]) -> Res<([u8; 32], usize)> {
        if self.take(4)? != tag {
            return Err("format");
        }
        let crc = self.u()? as u32;
        let mut computed = !0u32;
        for &x in self.0 {
            computed ^= x as u32;
            for _ in 0..8 {
                computed = (computed >> 1) ^ (0xedb88320 & 0u32.wrapping_sub(computed & 1));
            }
        }
        if !computed != crc {
            return Err("checksum");
        }
        let digest = self.take(32)?.try_into().unwrap();
        let n = self.u()?;
        if !(1..=200000).contains(&n) {
            return Err("settings");
        }
        Ok((digest, n))
    }
}
pub struct Setting {
    pub sid: usize,
    pub tid: usize,
    pub title: String,
    pub mode: String,
    pub meter: String,
    pub dance: String,
    pub start: usize,
    pub end: usize,
}
impl Setting {
    pub fn info(&self) -> Value {
        json!({"tid":self.tid.to_string(),"sid":self.sid.to_string(),"title":self.title,"mode":self.mode,"meter":self.meter,"dance":self.dance})
    }
}
pub struct Score {
    pub abc: String,
    pub unit: usize,
    pub parts: Vec<Vec<u8>>,
}
pub struct Db {
    pub settings: Vec<Setting>,
    pub notes: Vec<u8>,
    pub scores: Vec<Score>,
    pub hash: [u8; 32],
    offset: Vec<usize>,
    post: Vec<[u8; 3]>,
    page: Vec<u32>,
}
pub fn shape(p: &[u8]) -> usize {
    let mut key = 0;
    for i in 1..5 {
        key = 12 * key + ((p[i] + 12 - p[0]) % 12) as usize
    }
    key
}
impl Db {
    pub fn read(raw: &[u8]) -> Res<Self> {
        let mut r = Reader(raw);
        let (hash, n) = r.header(b"TCD1")?;
        let mut settings = Vec::with_capacity(n);
        let mut notes = Vec::new();
        let mut counts = vec![0usize; 20736];
        let mut page = vec![];
        for i in 0..n {
            let sid = r.u()?;
            let tid = r.u()?;
            let title = r.text()?;
            let mode = r.text()?;
            let meter = r.text()?;
            let dance = r.text()?;
            let len = r.short()?;
            let start = notes.len();
            let end = start + len;
            if end > 1 << 24 || len > 8192 {
                return Err("catalogue_limit");
            }
            for &x in r.take(len.div_ceil(2))? {
                if x >> 4 >= 12 || x & 15 >= 12 {
                    return Err("pitch");
                }
                notes.push(x >> 4);
                if notes.len() < end {
                    notes.push(x & 15)
                }
            }
            while page.len() * 64 < end {
                page.push(i as u32)
            }
            for window in notes[start..end].windows(5) {
                counts[shape(window)] += 1
            }
            settings.push(Setting {
                sid,
                tid,
                title,
                mode,
                meter,
                dance,
                start,
                end,
            });
        }
        if !r.0.is_empty() {
            return Err("trailing");
        }
        let mut offset = vec![0];
        for &c in &counts {
            offset.push(offset.last().unwrap() + if c <= 8192 { c } else { 0 })
        }
        let mut post = vec![[0u8; 3]; *offset.last().unwrap()];
        let mut next = offset.clone();
        for s in &settings {
            for (j, w) in notes[s.start..s.end].windows(5).enumerate() {
                let h = shape(w);
                if counts[h] > 8192 {
                    continue;
                }
                let v = (s.start + j) as u32;
                post[next[h]] = [v as u8, (v >> 8) as u8, (v >> 16) as u8];
                next[h] += 1;
            }
        }
        Ok(Self {
            settings,
            notes,
            scores: vec![],
            hash,
            offset,
            post,
            page,
        })
    }
    pub fn frequency(&self, key: usize) -> usize {
        self.offset[key + 1] - self.offset[key]
    }
    pub fn hits(&self, key: usize) -> impl Iterator<Item = (usize, usize)> + '_ {
        self.post[self.offset[key]..self.offset[key + 1]]
            .iter()
            .map(|&[a, b, c]| {
                let pos = u32::from_le_bytes([a, b, c, 0]) as usize;
                let mut i = self.page[pos / 64] as usize;
                while self.settings[i].end <= pos {
                    i += 1
                }
                (i, pos)
            })
    }
    pub fn scores(&mut self, raw: &[u8]) -> Res<()> {
        let mut r = Reader(raw);
        if r.header(b"TCS1")? != (self.hash, self.settings.len()) {
            return Err("snapshot");
        }
        let mut scores = Vec::new();
        for s in &self.settings {
            if r.u()? != s.sid {
                return Err("setting");
            }
            let abc = r.text()?;
            let unit = r.take(1)?[0] as usize;
            let count = r.take(1)?[0];
            if count > 26 || count > 0 && unit == 0 {
                return Err("parts");
            }
            let mut parts: Vec<Vec<u8>> = vec![];
            for _ in 0..count {
                let n = r.take(1)?[0] as usize;
                let v = r.take(n)?;
                if !(12..=192).contains(&n) || v.iter().any(|&p| p > 127) {
                    return Err("part");
                }
                if !parts.iter().any(|p| {
                    p.len() == n
                        && p.iter()
                            .zip(v)
                            .filter(|(a, b)| **a % 12 == **b % 12)
                            .count()
                            * 10
                            >= 9 * n
                }) {
                    parts.push(v.to_vec())
                }
            }
            scores.push(Score { abc, unit, parts });
        }
        if !r.0.is_empty() {
            return Err("trailing");
        }
        self.scores = scores;
        Ok(())
    }
}
