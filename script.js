(() => {
  const CIRC = 653.45;
  const GAUGE_MAX = 500; // Mbps scale for the dial

  const $ = (id) => document.getElementById(id);
  const reading = $('reading');
  const phase = $('phase');
  const goBtn = $('go');
  const goLabel = $('goLabel');
  const fill = document.querySelector('.gauge-fill');
  const log = $('log');

  const els = {
    ping: $('ping'), jitter: $('jitter'),
    download: $('download'), upload: $('upload'), ip: $('ip')
  };

  // ---- theme switcher ----
  const themeToggle = $('themeToggle');
  function initTheme() {
    const savedTheme = localStorage.getItem('theme');
    const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
    if (savedTheme === 'light' || (!savedTheme && prefersLight)) {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }
  }
  themeToggle.addEventListener('click', () => {
    const isLight = document.body.classList.toggle('light-theme');
    localStorage.setItem('theme', isLight ? 'light' : 'dark');
  });
  initTheme();

  // ---- advanced collapsible menu panel ----
  const advancedToggle = $('advancedToggle');
  const advancedContent = $('advancedContent');
  advancedToggle.addEventListener('click', () => {
    const isExpanded = advancedToggle.getAttribute('aria-expanded') === 'true';
    advancedToggle.setAttribute('aria-expanded', !isExpanded);
    advancedContent.style.display = isExpanded ? 'none' : 'flex';
  });

  // ---- advanced tabs navigation ----
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      tabBtns.forEach(b => b.classList.remove('active'));
      tabPanels.forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      $(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  // ---- settings management ----
  const settingThreads = $('setting-threads');
  const settingPlanSpeed = $('setting-plan-speed');
  const toggleThreadText = $('toggle-thread-text');

  settingThreads.addEventListener('change', () => {
    const isMulti = settingThreads.checked;
    toggleThreadText.textContent = isMulti ? 'Multi-Connection' : 'Single Connection';
    localStorage.setItem('setting-threads', isMulti ? 'true' : 'false');
  });

  settingPlanSpeed.addEventListener('input', () => {
    const val = settingPlanSpeed.value;
    localStorage.setItem('setting-plan-speed', val);
  });

  // load saved settings
  const savedThreads = localStorage.getItem('setting-threads');
  if (savedThreads === 'false') {
    settingThreads.checked = false;
    toggleThreadText.textContent = 'Single Connection';
  } else {
    settingThreads.checked = true;
    toggleThreadText.textContent = 'Multi-Connection';
  }

  const savedPlanSpeed = localStorage.getItem('setting-plan-speed');
  if (savedPlanSpeed) {
    settingPlanSpeed.value = savedPlanSpeed;
  }

  // ---- draw tick marks around the dial ----
  const ticksG = $('ticks');
  const TICK_COUNT = 40;
  for (let i = 0; i < TICK_COUNT; i++) {
    const a = (i / TICK_COUNT) * Math.PI * 2;
    const r1 = 96, r2 = i % 5 === 0 ? 86 : 91;
    const cx = 120, cy = 120;
    const x1 = cx + r1 * Math.cos(a), y1 = cy + r1 * Math.sin(a);
    const x2 = cx + r2 * Math.cos(a), y2 = cy + r2 * Math.sin(a);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    ticksG.appendChild(line);
  }

  function setGauge(mbps) {
    const pct = Math.min(mbps / GAUGE_MAX, 1);
    fill.style.strokeDashoffset = CIRC - pct * CIRC;
    reading.textContent = mbps >= 100 ? mbps.toFixed(0) : mbps.toFixed(1);
  }

  function setPhase(text) { phase.textContent = text; }
  function setLog(text) { log.textContent = text; }

  function resetUI() {
    setGauge(0);
    els.ping.textContent = '—';
    els.jitter.textContent = '—';
    els.download.textContent = '—';
    els.upload.textContent = '—';
    setPhase('ready');

    // Reset advanced diagnostics UI
    $('diag-bloat-grade').textContent = '—';
    $('diag-stability').textContent = '—';
    $('diag-down-ping').textContent = '—';
    $('diag-up-ping').textContent = '—';
    $('diag-efficiency').textContent = '—';
    $('diag-efficiency-wrap').style.display = 'none';
  }

  const DOWN_URL = (bytes) => `https://speed.cloudflare.com/__down?bytes=${bytes}`;
  const UP_URL = 'https://speed.cloudflare.com/__up';

  // ---- ping / jitter: small round trips ----
  async function measurePing(samples = 6) {
    const times = [];
    for (let i = 0; i < samples; i++) {
      const t0 = performance.now();
      await fetch(DOWN_URL(0), { cache: 'no-store', mode: 'cors' });
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const usable = times.slice(0, Math.max(3, times.length - 1)); // drop worst outlier
    const avg = usable.reduce((a, b) => a + b, 0) / usable.length;
    let jitterSum = 0;
    for (let i = 1; i < usable.length; i++) jitterSum += Math.abs(usable[i] - usable[i - 1]);
    const jitter = usable.length > 1 ? jitterSum / (usable.length - 1) : 0;
    return { ping: avg, jitter };
  }

  // ---- parallel latency under load prober ----
  let loadedPings = [];
  let loadedPingsInterval = null;

  function startLatencyProber() {
    loadedPings = [];
    loadedPingsInterval = setInterval(async () => {
      const t0 = performance.now();
      try {
        await fetch(DOWN_URL(0), { cache: 'no-store', mode: 'cors' });
        loadedPings.push(performance.now() - t0);
      } catch { }
    }, 1000);
  }

  function stopLatencyProber() {
    if (loadedPingsInterval) {
      clearInterval(loadedPingsInterval);
      loadedPingsInterval = null;
    }
    return [...loadedPings];
  }

  // ---- download: stream payload, calculate throughput ----
  async function measureDownload({ onProgress } = {}) {
    const isMulti = settingThreads.checked;
    const connCount = isMulti ? 3 : 1;
    const sizeBytes = Math.floor(60 * 1000 * 1000 / connCount); // split load if multi-conn
    const controller = new AbortController();
    const start = performance.now();
    const speeds = [];

    let totalReceived = 0;
    let lastTick = start;
    let lastBytes = 0;

    const downloadStream = async () => {
      const res = await fetch(DOWN_URL(sizeBytes), { cache: 'no-store', mode: 'cors', signal: controller.signal });
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalReceived += value.length;

        const now = performance.now();
        const dt = now - lastTick;
        if (dt > 200) {
          const dBytes = totalReceived - lastBytes;
          const mbps = (dBytes * 8) / (dt / 1000) / 1e6;
          speeds.push(mbps);
          onProgress && onProgress(mbps);
          lastTick = now;
          lastBytes = totalReceived;
        }
        if (now - start > 9000) { controller.abort(); break; }
      }
    };

    const connections = [];
    for (let i = 0; i < connCount; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, 60)); // slight stagger
      connections.push(downloadStream());
    }

    try {
      await Promise.all(connections);
    } catch (err) {
      if (err.name !== 'AbortError') throw err;
    }

    const totalTime = (performance.now() - start) / 1000;
    let finalSpeed = 0;
    if (speeds.length >= 4) {
      const sorted = [...speeds].sort((a, b) => a - b);
      const trimmed = sorted.slice(Math.floor(sorted.length * 0.2), Math.ceil(sorted.length * 0.9));
      finalSpeed = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
    } else {
      finalSpeed = (totalReceived * 8) / totalTime / 1e6;
    }
    return { speed: finalSpeed, samples: speeds };
  }

  // ---- upload: concurrent chunk posting ----
  async function measureUpload({ onProgress } = {}) {
    const isMulti = settingThreads.checked;
    const connCount = isMulti ? 3 : 1;
    const chunkBytes = isMulti ? 2 * 1000 * 1000 : 4 * 1000 * 1000; // smaller chunk for parallel uploads
    const maxDuration = 8000;
    const blob = new Blob([new Uint8Array(chunkBytes)]);
    const speeds = [];
    const overallStart = performance.now();

    const uploadWorker = async () => {
      while (performance.now() - overallStart < maxDuration) {
        const t0 = performance.now();
        try {
          const res = await fetch(UP_URL, {
            method: 'POST',
            mode: 'cors',
            cache: 'no-store',
            body: blob
          });
          await res.text();
          const dt = (performance.now() - t0) / 1000;
          const mbps = (chunkBytes * 8) / dt / 1e6;
          speeds.push(mbps);
          onProgress && onProgress(mbps);
        } catch {
          break;
        }
      }
    };

    const connections = [];
    for (let i = 0; i < connCount; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, 100)); // stagger
      connections.push(uploadWorker());
    }
    await Promise.all(connections);

    if (!speeds.length) throw new Error('upload failed');
    const sorted = [...speeds].sort((a, b) => a - b);
    const trimmed = sorted.length >= 4
      ? sorted.slice(Math.floor(sorted.length * 0.2), Math.ceil(sorted.length * 0.9))
      : sorted;
    const finalSpeed = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
    return { speed: finalSpeed, samples: speeds };
  }

  // ---- metrics helpers ----
  function calculateStability(samples) {
    if (!samples || samples.length < 4) return 100;
    const steady = samples.slice(Math.floor(samples.length * 0.2));
    if (steady.length === 0) return 100;
    const avg = steady.reduce((a, b) => a + b, 0) / steady.length;
    let sumSq = 0;
    for (const s of steady) sumSq += Math.pow(s - avg, 2);
    const stdDev = Math.sqrt(sumSq / steady.length);
    const cv = avg > 0 ? stdDev / avg : 0;
    return Math.max(0, Math.min(100, Math.round((1 - cv) * 100)));
  }

  function getBufferbloatGrade(idle, downLoaded, upLoaded) {
    const dInc = Math.max(0, downLoaded - idle);
    const uInc = Math.max(0, upLoaded - idle);
    const totalInc = dInc + uInc;

    if (totalInc <= 5) return 'A+';
    if (totalInc <= 15) return 'A';
    if (totalInc <= 30) return 'B';
    if (totalInc <= 60) return 'C';
    if (totalInc <= 150) return 'D';
    return 'F';
  }

  // ---- local storage history management ----
  function saveToHistory(down, up, ping, jitter, bloatGrade) {
    const history = JSON.parse(localStorage.getItem('speedtest_history') || '[]');
    const newEntry = {
      date: new Date().toISOString(),
      down: down.toFixed(1),
      up: up.toFixed(1),
      ping: ping.toFixed(0),
      jitter: jitter.toFixed(1),
      bloat: bloatGrade
    };
    history.unshift(newEntry); // newest first
    localStorage.setItem('speedtest_history', JSON.stringify(history.slice(0, 50))); // limit to 50
    renderHistory();
  }

  function renderHistory() {
    const history = JSON.parse(localStorage.getItem('speedtest_history') || '[]');
    const tbody = $('history-rows');
    if (history.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-history">No tests run yet</td></tr>';
      return;
    }
    tbody.innerHTML = history.map(entry => {
      const dateFormatted = new Date(entry.date).toLocaleString([], {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      });
      return `
        <tr>
          <td>${dateFormatted}</td>
          <td>${entry.down} <span style="color: var(--grey-2); font-size: 9px;">Mbps</span></td>
          <td>${entry.up} <span style="color: var(--grey-2); font-size: 9px;">Mbps</span></td>
          <td>${entry.ping} <span style="color: var(--grey-2); font-size: 9px;">ms</span></td>
          <td><span class="bloat-grade-lbl Grade-${entry.bloat}">${entry.bloat}</span></td>
        </tr>
      `;
    }).join('');
  }

  function clearHistory() {
    localStorage.removeItem('speedtest_history');
    renderHistory();
  }

  function exportCSV() {
    const history = JSON.parse(localStorage.getItem('speedtest_history') || '[]');
    if (history.length === 0) return;

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Date,Download (Mbps),Upload (Mbps),Ping (ms),Jitter (ms),Bufferbloat Grade\r\n";

    history.forEach(e => {
      csvContent += `"${new Date(e.date).toLocaleString()}",${e.down},${e.up},${e.ping},${e.jitter},${e.bloat}\r\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `speedtest_history_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  $('btn-export').addEventListener('click', exportCSV);
  $('btn-clear-history').addEventListener('click', clearHistory);

  async function fetchIP() {
    try {
      const res = await fetch('https://speed.cloudflare.com/meta', { cache: 'no-store' });
      const j = await res.json();
      els.ip.textContent = `${j.clientIp || '—'}${j.city ? ' · ' + j.city : ''}`;
    } catch {
      els.ip.textContent = 'unavailable';
    }
  }

  async function runTest() {
    goBtn.disabled = true;
    goLabel.textContent = 'Testing…';
    resetUI();

    try {
      setPhase('checking latency');
      setLog('sending probes');
      const { ping, jitter } = await measurePing();
      els.ping.textContent = ping.toFixed(0);
      els.jitter.textContent = jitter.toFixed(1);

      setPhase('measuring download');
      setLog('streaming payload');
      startLatencyProber();
      const { speed: down, samples: downSamples } = await measureDownload({ onProgress: setGauge });
      const downPings = stopLatencyProber();
      els.download.textContent = down.toFixed(1);
      setGauge(down);

      setPhase('measuring upload');
      setLog('sending payload');
      setGauge(0);
      startLatencyProber();
      const { speed: up, samples: upSamples } = await measureUpload({ onProgress: setGauge });
      const upPings = stopLatencyProber();
      els.upload.textContent = up.toFixed(1);
      setGauge(up);

      setPhase('complete');
      setLog('done');

      // ---- Process advanced statistics ----
      const downStability = calculateStability(downSamples);
      const upStability = calculateStability(upSamples);
      const avgStability = Math.round((downStability + upStability) / 2);

      const avgDownPing = downPings.length > 0 ? (downPings.reduce((a, b) => a + b, 0) / downPings.length) : ping;
      const avgUpPing = upPings.length > 0 ? (upPings.reduce((a, b) => a + b, 0) / upPings.length) : ping;
      const bloatGrade = getBufferbloatGrade(ping, avgDownPing, avgUpPing);

      // Render Diagnostics values
      $('diag-bloat-grade').textContent = bloatGrade;
      $('diag-stability').textContent = `${avgStability}%`;
      $('diag-down-ping').textContent = `${avgDownPing.toFixed(0)} ms`;
      $('diag-up-ping').textContent = `${avgUpPing.toFixed(0)} ms`;

      // Show ISP Plan Efficiency if available
      const planVal = parseFloat(settingPlanSpeed.value);
      if (planVal > 0) {
        const efficiency = Math.min(100, Math.round((down / planVal) * 100));
        $('diag-efficiency').textContent = `${efficiency}%`;
        $('diag-efficiency-wrap').style.display = 'block';
      }

      // Save to local storage history
      saveToHistory(down, up, ping, jitter, bloatGrade);

    } catch (err) {
      setPhase('connection error');
      setLog(err.message || 'test failed');
    } finally {
      goBtn.disabled = false;
      goLabel.textContent = 'Run Again';
    }
  }

  goBtn.addEventListener('click', runTest);
  fetchIP();
  resetUI();
  renderHistory();
})();
