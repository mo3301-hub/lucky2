// ===== สถานะหลักของโปรแกรม =====
const state = {
  allNumbers: [],       // รายการตัวเลขทั้งหมดที่ผู้ใช้ตั้งค่าไว้
  remainingNumbers: [], // รายการตัวเลขที่ยังไม่ถูกจับ
  history: [],          // ประวัติการจับฉลาก (เรียงจากครั้งแรก -> ล่าสุด)
  isConfirmed: false,   // ยืนยันรายการพร้อมสุ่มแล้วหรือยัง
  isDrawing: false,     // กำลังอยู่ในแอนิเมชันจับฉลากหรือไม่
  soundEnabled: true,   // เปิดหรือปิดเสียงประกอบ
  pendingAction: null,  // เก็บคำสั่งที่รอยืนยันจาก Modal
};

// ===== อ้างอิง Element บนหน้าเว็บ =====
const el = {
  statusBanner: document.getElementById("statusBanner"),
  remainingCount: document.getElementById("remainingCount"),
  drawnCount: document.getElementById("drawnCount"),
  totalCount: document.getElementById("totalCount"),
  poolCountLabel: document.getElementById("poolCountLabel"),
  lockBadge: document.getElementById("lockBadge"),

  soundToggleBtn: document.getElementById("soundToggleBtn"),
  newRoundBtn: document.getElementById("newRoundBtn"),
  resetAllBtn: document.getElementById("resetAllBtn"),

  tabRangeBtn: document.getElementById("tabRangeBtn"),
  tabCustomBtn: document.getElementById("tabCustomBtn"),
  rangePanel: document.getElementById("rangePanel"),
  customPanel: document.getElementById("customPanel"),

  rangeStart: document.getElementById("rangeStart"),
  rangeEnd: document.getElementById("rangeEnd"),
  applyRangeBtn: document.getElementById("applyRangeBtn"),

  customNumbersInput: document.getElementById("customNumbersInput"),
  applyCustomBtn: document.getElementById("applyCustomBtn"),

  singleNumberInput: document.getElementById("singleNumberInput"),
  addSingleBtn: document.getElementById("addSingleBtn"),

  numberPool: document.getElementById("numberPool"),
  confirmListBtn: document.getElementById("confirmListBtn"),

  giftCard: document.getElementById("giftCard"),
  rollingDisplay: document.getElementById("rollingDisplay"),
  stageHint: document.getElementById("stageHint"),
  resultNumber: document.getElementById("resultNumber"),
  resultOrder: document.getElementById("resultOrder"),
  drawBtn: document.getElementById("drawBtn"),
  drawNote: document.getElementById("drawNote"),

  historyList: document.getElementById("historyList"),
  clearHistoryBtn: document.getElementById("clearHistoryBtn"),

  confirmModal: document.getElementById("confirmModal"),
  modalTitle: document.getElementById("modalTitle"),
  modalMessage: document.getElementById("modalMessage"),
  modalCancelBtn: document.getElementById("modalCancelBtn"),
  modalConfirmBtn: document.getElementById("modalConfirmBtn"),

  confettiCanvas: document.getElementById("confettiCanvas"),
};

// ===== ระบบเสียงด้วย Web Audio API (ไม่ต้องใช้ไฟล์เสียงภายนอก) =====
let audioCtx = null;

function ensureAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

// เสียงติ๊กตอนสลับเลข
function playTickSound(progress = 0) {
  if (!state.soundEnabled) return;
  ensureAudioContext();
  if (!audioCtx) return;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = "triangle";
  // ยิ่งใกล้หยุด เสียงยิ่งทุ้มลงเล็กน้อยเพื่อสร้างความตื่นเต้น
  const freq = 620 - progress * 220;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);

  gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.06);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.065);
}

// เสียงตอนเปิดเผยผลลัพธ์ (เสียงฉลองแบบสดใส)
function playRevealSound() {
  if (!state.soundEnabled) return;
  ensureAudioContext();
  if (!audioCtx) return;

  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
  notes.forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const startTime = audioCtx.currentTime + idx * 0.09;

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.14, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.42);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(startTime);
    osc.stop(startTime + 0.45);
  });
}

// ===== ฟังก์ชันแสดงแถบแจ้งเตือน =====
let bannerTimer = null;
function showBanner(message, type = "info", duration = 3500) {
  el.statusBanner.textContent = message;
  el.statusBanner.className = `status-banner ${type}`;
  clearTimeout(bannerTimer);
  if (duration > 0) {
    bannerTimer = setTimeout(() => {
      el.statusBanner.classList.add("hidden");
    }, duration);
  }
}

// ===== ฟังก์ชันจัดการ Modal ยืนยัน =====
function openModal(title, message, onConfirm) {
  el.modalTitle.textContent = title;
  el.modalMessage.textContent = message;
  state.pendingAction = onConfirm;
  el.confirmModal.classList.remove("hidden");
}

function closeModal() {
  el.confirmModal.classList.add("hidden");
  state.pendingAction = null;
}

// ===== ฟังก์ชันอัปเดตหน้าจอทั้งหมด =====
function renderAll() {
  // อัปเดตตัวเลขสถิติ
  el.totalCount.textContent = state.allNumbers.length;
  el.remainingCount.textContent = state.remainingNumbers.length;
  el.drawnCount.textContent = state.history.length;
  el.poolCountLabel.textContent = state.allNumbers.length;

  // แสดงสถานะล็อก/ปลดล็อกรายการ
  if (state.isConfirmed) {
    el.lockBadge.textContent = "ยืนยันแล้ว";
    el.lockBadge.className = "badge badge-locked";
    el.confirmListBtn.textContent = "✏️ แก้ไขรายการตัวเลข";
    el.confirmListBtn.className = "btn btn-outline full-width";
  } else {
    el.lockBadge.textContent = "แก้ไขได้";
    el.lockBadge.className = "badge badge-open";
    el.confirmListBtn.textContent = "✅ ยืนยันรายการและพร้อมจับฉลาก";
    el.confirmListBtn.className = "btn btn-primary full-width";
  }

  // เปิด/ปิดปุ่มฝั่งตั้งค่าระหว่างยืนยันหรือกำลังสุ่ม
  const disableSetup = state.isConfirmed || state.isDrawing;
  el.rangeStart.disabled = disableSetup;
  el.rangeEnd.disabled = disableSetup;
  el.applyRangeBtn.disabled = disableSetup;
  el.customNumbersInput.disabled = disableSetup;
  el.applyCustomBtn.disabled = disableSetup;
  el.singleNumberInput.disabled = disableSetup;
  el.addSingleBtn.disabled = disableSetup;
  el.confirmListBtn.disabled = state.isDrawing;

  // อัปเดตปุ่มควบคุมหลัก
  el.newRoundBtn.disabled = state.isDrawing || state.allNumbers.length === 0;
  el.resetAllBtn.disabled = state.isDrawing;
  el.clearHistoryBtn.disabled = state.isDrawing || state.history.length === 0;

  // อัปเดตปุ่มเริ่มจับฉลาก
  if (!state.isConfirmed) {
    el.drawBtn.disabled = true;
    el.drawNote.textContent = 'กรุณากด "ยืนยันรายการ" ทางด้านซ้ายก่อนเริ่มจับฉลาก';
  } else if (state.remainingNumbers.length === 0) {
    el.drawBtn.disabled = true;
    el.drawNote.textContent = '🎉 หมายเลขหมดแล้ว! กดปุ่ม "เริ่มรอบใหม่" เพื่อคืนตัวเลขทั้งหมด';
  } else {
    el.drawBtn.disabled = state.isDrawing;
    el.drawNote.textContent = `เหลือตัวเลขให้จับอีก ${state.remainingNumbers.length} หมายเลข`;
  }

  // วาดรายการชิปตัวเลข
  el.numberPool.innerHTML = "";
  if (state.allNumbers.length === 0) {
    el.numberPool.innerHTML = '<span class="empty-state">ยังไม่มีตัวเลข กรุณากำหนดช่วงหรือกรอกตัวเลข</span>';
  } else {
    const drawnSet = new Set(state.history.map((item) => item.value));
    state.allNumbers.forEach((num) => {
      const chip = document.createElement("span");
      chip.className = `num-chip ${drawnSet.has(num) ? "drawn" : ""}`;
      chip.textContent = num;

      if (!state.isConfirmed) {
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "chip-remove";
        removeBtn.textContent = "×";
        removeBtn.title = `ลบเลข ${num}`;
        removeBtn.addEventListener("click", () => removeNumber(num));
        chip.appendChild(removeBtn);
      }

      el.numberPool.appendChild(chip);
    });
  }

  // วาดประวัติการจับฉลาก (เรียงจากครั้งแรก -> ล่าสุด)
  el.historyList.innerHTML = "";
  if (state.history.length === 0) {
    el.historyList.innerHTML = '<div class="empty-state">ยังไม่มีประวัติการจับฉลากในรอบนี้</div>';
  } else {
    state.history.forEach((entry, index) => {
      const item = document.createElement("div");
      item.className = "history-item";
      item.innerHTML = `
        <span class="history-order">ครั้งที่ ${index + 1}</span>
        <span class="history-num">${entry.value}</span>
      `;
      el.historyList.appendChild(item);
    });
  }
}

// ===== ฟังก์ชันจัดการตัวเลข =====
function setNumbers(list) {
  const unique = [...new Set(list)];
  state.allNumbers = unique;
  state.remainingNumbers = [...unique];
  state.history = [];
  state.isConfirmed = false;
  resetCardView();
  renderAll();
}

function applyRange() {
  const start = parseInt(el.rangeStart.value, 10);
  const end = parseInt(el.rangeEnd.value, 10);

  if (Number.isNaN(start) || Number.isNaN(end)) {
    showBanner("กรุณากรอกตัวเลขเริ่มต้นและสิ้นสุดให้ถูกต้อง", "error");
    return;
  }
  if (start > end) {
    showBanner("เลขเริ่มต้นต้องน้อยกว่าหรือเท่ากับเลขสิ้นสุด", "error");
    return;
  }
  if (end - start > 500) {
    showBanner("เพื่อความลื่นไหล กำหนดช่วงได้ไม่เกิน 500 หมายเลขต่อครั้ง", "error");
    return;
  }

  const list = [];
  for (let i = start; i <= end; i++) {
    list.push(i);
  }
  setNumbers(list);
  showBanner(`สร้างรายการตัวเลข ${start} – ${end} จำนวน ${list.length} หมายเลขเรียบร้อยแล้ว`, "success");
}

function applyCustomNumbers() {
  const raw = el.customNumbersInput.value.trim();
  if (!raw) {
    showBanner("กรุณากรอกตัวเลขอย่างน้อย 1 ตัว", "error");
    return;
  }

  const tokens = raw.split(/[\s,]+/).filter(Boolean);
  const parsed = [];
  const invalidTokens = [];

  tokens.forEach((tok) => {
    if (/^-?\d+$/.test(tok)) {
      parsed.push(parseInt(tok, 10));
    } else {
      invalidTokens.push(tok);
    }
  });

  if (invalidTokens.length > 0) {
    showBanner(`พบข้อมูลที่ไม่ใช่ตัวเลขจำนวนเต็ม: ${invalidTokens.join(", ")}`, "error");
    return;
  }
  if (parsed.length === 0) {
    showBanner("ไม่พบตัวเลขที่ถูกต้อง", "error");
    return;
  }

  const uniqueCount = new Set(parsed).size;
  const dupCount = parsed.length - uniqueCount;
  setNumbers(parsed);

  if (dupCount > 0) {
    showBanner(`นำเข้าสำเร็จ ${uniqueCount} หมายเลข (ตัดตัวเลขซ้ำออกอัตโนมัติ ${dupCount} ตัว)`, "info", 4500);
  } else {
    showBanner(`นำเข้าตัวเลขสำเร็จจำนวน ${uniqueCount} หมายเลข`, "success");
  }
}

function addSingleNumber() {
  const raw = el.singleNumberInput.value.trim();
  if (raw === "" || Number.isNaN(Number(raw)) || !Number.isInteger(Number(raw))) {
    showBanner("กรุณากรอกตัวเลขจำนวนเต็มที่ถูกต้อง", "error");
    return;
  }
  const num = parseInt(raw, 10);
  if (state.allNumbers.includes(num)) {
    showBanner(`หมายเลข ${num} มีอยู่ในรายการแล้ว (ห้ามซ้ำ)`, "error");
    return;
  }

  state.allNumbers.push(num);
  state.remainingNumbers.push(num);
  el.singleNumberInput.value = "";
  renderAll();
  showBanner(`เพิ่มหมายเลข ${num} เข้าสู่รายการแล้ว`, "success", 2000);
}

function removeNumber(num) {
  if (state.isConfirmed || state.isDrawing) return;
  state.allNumbers = state.allNumbers.filter((n) => n !== num);
  state.remainingNumbers = state.remainingNumbers.filter((n) => n !== num);
  renderAll();
}

function toggleConfirmList() {
  if (state.isDrawing) return;

  if (!state.isConfirmed) {
    if (state.allNumbers.length === 0) {
      showBanner("กรุณาเพิ่มตัวเลขอย่างน้อย 1 หมายเลขก่อนยืนยัน", "error");
      return;
    }
    state.isConfirmed = true;
    state.remainingNumbers = [...state.allNumbers];
    state.history = [];
    resetCardView();
    el.stageHint.textContent = "พร้อมแล้ว! กดปุ่มเริ่มจับฉลากได้เลย";
    showBanner("ยืนยันรายการเรียบร้อย! พร้อมเริ่มจับฉลากของขวัญ", "success");
  } else {
    // ปลดล็อกเพื่อแก้ไขรายการ (จะเคลียร์ประวัติรอบเดิมเพื่อป้องกันข้อมูลไม่ตรงกัน)
    if (state.history.length > 0) {
      openModal(
        "แก้ไขรายการตัวเลข",
        "การกลับไปแก้ไขรายการจะล้างประวัติการจับฉลากรอบนี้ ต้องการดำเนินการต่อหรือไม่?",
        () => {
          state.isConfirmed = false;
          state.remainingNumbers = [...state.allNumbers];
          state.history = [];
          resetCardView();
          renderAll();
          showBanner("ปลดล็อกรายการแล้ว สามารถเพิ่มหรือลบตัวเลขได้เลย", "info");
        }
      );
      return;
    }
    state.isConfirmed = false;
    resetCardView();
  }
  renderAll();
}

// ===== ฟังก์ชันรีเซ็ตหน้าการ์ด =====
function resetCardView() {
  el.giftCard.classList.remove("revealed", "shaking");
  el.rollingDisplay.textContent = "?";
  el.stageHint.textContent = state.isConfirmed
    ? "พร้อมแล้ว! กดปุ่มเริ่มจับฉลากได้เลย"
    : "ยืนยันรายการแล้วกดเริ่มจับฉลาก!";
}

// ===== ฟังก์ชันสุ่มและแอนิเมชันจับฉลาก =====
function startDraw() {
  if (state.isDrawing || !state.isConfirmed) return;
  if (state.remainingNumbers.length === 0) {
    showBanner("หมายเลขหมดแล้ว! กรุณากดเริ่มรอบใหม่", "info");
    renderAll();
    return;
  }

  ensureAudioContext();
  state.isDrawing = true;
  el.drawBtn.disabled = true;
  el.giftCard.classList.remove("revealed");
  el.giftCard.classList.add("shaking");
  el.stageHint.textContent = "กำลังจับฉลาก ลุ้นระทึก... ✨";
  renderAll();

  // สุ่มเลือกผลลัพธ์จริงด้วย Math.random() จากรายการที่เหลืออยู่เท่านั้น
  const winningIndex = Math.floor(Math.random() * state.remainingNumbers.length);
  const winningNumber = state.remainingNumbers[winningIndex];

  // กำหนดจำนวนก้าวในการสลับตัวเลข แล้วค่อย ๆ ลดความเร็วก่อนหยุด
  const totalSteps = 26;
  let currentStep = 0;

  function runStep() {
    currentStep++;
    const progress = currentStep / totalSteps;

    // ระหว่างสุ่มจะแสดงเลขสุ่มจากรายการที่เหลืออยู่ (ก้าวสุดท้ายแสดงเลขที่ชนะ)
    if (currentStep < totalSteps) {
      const randomPreview =
        state.remainingNumbers[Math.floor(Math.random() * state.remainingNumbers.length)];
      el.rollingDisplay.textContent = randomPreview;
      playTickSound(progress);

      // ความหน่วงค่อย ๆ เพิ่มขึ้นแบบโค้ง (ช้าลงเรื่อย ๆ ก่อนหยุด)
      const delay = 45 + Math.pow(progress, 2.3) * 360;
      setTimeout(runStep, delay);
    } else {
      el.rollingDisplay.textContent = winningNumber;
      el.giftCard.classList.remove("shaking");
      el.stageHint.textContent = "เปิดฉลากของขวัญ!";

      // หน่วงเล็กน้อยก่อนพลิกเปิดฉลากผลลัพธ์
      setTimeout(() => {
        // นำตัวเลขออกจากรายการที่เหลือเพื่อป้องกันการสุ่มซ้ำ
        state.remainingNumbers.splice(winningIndex, 1);
        const order = state.history.length + 1;
        state.history.push({ value: winningNumber, order });

        el.resultNumber.textContent = winningNumber;
        el.resultOrder.textContent = `จับได้ครั้งที่ ${order}`;
        el.giftCard.classList.add("revealed");

        playRevealSound();
        launchConfetti();

        state.isDrawing = false;
        renderAll();

        if (state.remainingNumbers.length === 0) {
          showBanner(`จับได้หมายเลข ${winningNumber}! และตอนนี้หมายเลขหมดแล้ว 🎉`, "info", 5000);
        } else {
          showBanner(`ยินดีด้วย! จับได้หมายเลข ${winningNumber}`, "success", 3000);
        }
      }, 280);
    }
  }

  runStep();
}

// ===== ฟังก์ชันเริ่มรอบใหม่ / ล้างประวัติ / รีเซ็ตทั้งหมด =====
function startNewRound() {
  if (state.isDrawing || state.allNumbers.length === 0) return;
  openModal(
    "เริ่มรอบใหม่",
    "ต้องการคืนตัวเลขทั้งหมดกลับมาและล้างประวัติการจับฉลากในรอบนี้หรือไม่?",
    () => {
      state.remainingNumbers = [...state.allNumbers];
      state.history = [];
      state.isConfirmed = true;
      resetCardView();
      renderAll();
      showBanner("เริ่มรอบใหม่เรียบร้อย! คืนตัวเลขทั้งหมดกลับมาแล้ว", "success");
    }
  );
}

function clearHistoryOnly() {
  if (state.isDrawing || state.history.length === 0) return;
  openModal(
    "ยืนยันการล้างประวัติ",
    "คุณต้องการล้างประวัติการจับฉลากทั้งหมดและคืนตัวเลขกลับมาในรายการใช่หรือไม่?",
    () => {
      state.remainingNumbers = [...state.allNumbers];
      state.history = [];
      resetCardView();
      renderAll();
      showBanner("ล้างประวัติการจับฉลากเรียบร้อยแล้ว", "info");
    }
  );
}

function resetEverything() {
  if (state.isDrawing) return;
  openModal(
    "รีเซ็ตโปรแกรมทั้งหมด",
    "การรีเซ็ตจะลบรายการตัวเลขและประวัติทั้งหมด คุณแน่ใจหรือไม่?",
    () => {
      state.allNumbers = [];
      state.remainingNumbers = [];
      state.history = [];
      state.isConfirmed = false;
      el.customNumbersInput.value = "";
      el.singleNumberInput.value = "";
      resetCardView();
      renderAll();
      showBanner("รีเซ็ตข้อมูลทั้งหมดเรียบร้อยแล้ว", "info");
    }
  );
}

// ===== เอฟเฟกต์กระดาษโปรย (Confetti) =====
const ctx = el.confettiCanvas.getContext("2d");
let confettiPieces = [];
let confettiAnimId = null;

function resizeCanvas() {
  el.confettiCanvas.width = window.innerWidth;
  el.confettiCanvas.height = window.innerHeight;
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

function launchConfetti() {
  const colors = ["#d9384e", "#f47295", "#e6a82e", "#ffe08a", "#ffffff", "#ff8fab"];
  for (let i = 0; i < 95; i++) {
    confettiPieces.push({
      x: window.innerWidth * 0.5 + (Math.random() - 0.5) * 260,
      y: window.innerHeight * 0.35 + (Math.random() - 0.5) * 80,
      w: 7 + Math.random() * 6,
      h: 10 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      vx: (Math.random() - 0.5) * 11,
      vy: -6 - Math.random() * 9,
      gravity: 0.25 + Math.random() * 0.12,
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.25,
      alpha: 1,
    });
  }

  if (!confettiAnimId) {
    animateConfetti();
  }
}

function animateConfetti() {
  ctx.clearRect(0, 0, el.confettiCanvas.width, el.confettiCanvas.height);

  confettiPieces = confettiPieces.filter((p) => p.alpha > 0.02 && p.y < el.confettiCanvas.height + 30);

  confettiPieces.forEach((p) => {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.gravity;
    p.rotation += p.vr;
    p.alpha -= 0.008;

    ctx.save();
    ctx.globalAlpha = Math.max(p.alpha, 0);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  });

  if (confettiPieces.length > 0) {
    confettiAnimId = requestAnimationFrame(animateConfetti);
  } else {
    confettiAnimId = null;
  }
}

// ===== ผูก Event Listeners =====
el.tabRangeBtn.addEventListener("click", () => {
  el.tabRangeBtn.classList.add("active");
  el.tabCustomBtn.classList.remove("active");
  el.rangePanel.classList.remove("hidden");
  el.customPanel.classList.add("hidden");
});

el.tabCustomBtn.addEventListener("click", () => {
  el.tabCustomBtn.classList.add("active");
  el.tabRangeBtn.classList.remove("active");
  el.customPanel.classList.remove("hidden");
  el.rangePanel.classList.add("hidden");
});

el.applyRangeBtn.addEventListener("click", applyRange);
el.applyCustomBtn.addEventListener("click", applyCustomNumbers);
el.addSingleBtn.addEventListener("click", addSingleNumber);
el.singleNumberInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addSingleNumber();
});

el.confirmListBtn.addEventListener("click", toggleConfirmList);
el.drawBtn.addEventListener("click", startDraw);
el.newRoundBtn.addEventListener("click", startNewRound);
el.clearHistoryBtn.addEventListener("click", clearHistoryOnly);
el.resetAllBtn.addEventListener("click", resetEverything);

el.soundToggleBtn.addEventListener("click", () => {
  state.soundEnabled = !state.soundEnabled;
  el.soundToggleBtn.textContent = state.soundEnabled ? "🔊 เสียง: เปิด" : "🔇 เสียง: ปิด";
});

el.modalCancelBtn.addEventListener("click", closeModal);
el.modalConfirmBtn.addEventListener("click", () => {
  const action = state.pendingAction;
  closeModal();
  if (typeof action === "function") action();
});
el.confirmModal.addEventListener("click", (e) => {
  if (e.target === el.confirmModal) closeModal();
});

// ===== ค่าเริ่มต้นเมื่อเปิดเว็บครั้งแรก (โหลดตัวอย่าง 1-20 พร้อมแก้ไข) =====
applyRange();