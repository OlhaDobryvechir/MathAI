(() => {
  "use strict";

  // ---------- Стан ----------
  const bounds = { xMin: -200, xMax: 200, yMin: -100, yMax: 100 };
  const functions = []; // { id, formula, color, fn }
  let nextId = 1;

  // ---------- DOM ----------
  const canvas = document.getElementById("plot");
  const ctx = canvas.getContext("2d");
  const coordsEl = document.getElementById("coords");

  const boundsForm = document.getElementById("bounds-form");
  const boundsError = document.getElementById("bounds-error");
  const inputs = {
    xMin: document.getElementById("x-min"),
    xMax: document.getElementById("x-max"),
    yMin: document.getElementById("y-min"),
    yMax: document.getElementById("y-max"),
  };

  const addBtn = document.getElementById("add-btn");
  const listEl = document.getElementById("func-list");
  const emptyHint = document.getElementById("empty-hint");

  const modal = document.getElementById("modal");
  const funcForm = document.getElementById("func-form");
  const formulaInput = document.getElementById("func-formula");
  const colorInput = document.getElementById("func-color");
  const funcError = document.getElementById("func-error");
  const cancelBtn = document.getElementById("cancel-btn");

  const PALETTE = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];

  // ---------- Компіляція формули ----------
  // Усі властивості Math (sin, cos, PI, sqrt, ...) доступні у формулі без префікса.
  const MATH_NAMES = Object.getOwnPropertyNames(Math);
  const MATH_VALUES = MATH_NAMES.map((n) => Math[n]);

  function compileFormula(formula) {
    const expr = formula.trim();
    if (!expr) throw new Error("Введіть формулу.");
    const jsExpr = expr.replace(/\^/g, "**");

    let raw;
    try {
      raw = new Function("x", ...MATH_NAMES, `"use strict"; return (${jsExpr});`);
    } catch (e) {
      let msg = `Синтаксична помилка: ${e.message}`;
      if (/\*\*/.test(jsExpr) && /unary|exponent|\*\*/i.test(e.message)) {
        msg += ". Для від'ємного степеня використовуйте дужки, напр. -(x^2) або (-x)^2.";
      }
      throw new Error(msg);
    }

    const fn = (x) => raw(x, ...MATH_VALUES);

    // Перевірка: функція має повертати число хоча б в одній точці
    let ok = false;
    for (const x of [0, 1, -1, 0.5, 2, 10, -10, 100]) {
      let y;
      try {
        y = fn(x);
      } catch (e) {
        throw new Error(`Помилка обчислення: ${e.message}`);
      }
      if (typeof y !== "number") {
        throw new Error("Вираз має повертати число.");
      }
      if (Number.isFinite(y)) ok = true;
    }
    if (!ok) throw new Error("Функція не визначена в жодній тестовій точці.");
    return fn;
  }

  // ---------- Малювання ----------
  let width = 0;
  let height = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  const toPx = (x) => ((x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * width;
  const toPy = (y) => height - ((y - bounds.yMin) / (bounds.yMax - bounds.yMin)) * height;
  const fromPx = (px) => bounds.xMin + (px / width) * (bounds.xMax - bounds.xMin);
  const fromPy = (py) => bounds.yMin + ((height - py) / height) * (bounds.yMax - bounds.yMin);

  // "Гарний" крок сітки: 1, 2, 5 × 10^n
  function niceStep(range, pixels, minPxPerTick = 70) {
    const rough = range / Math.max(1, pixels / minPxPerTick);
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const frac = rough / pow;
    const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
    return nice * pow;
  }

  function formatTick(v, step) {
    const decimals = Math.max(0, -Math.floor(Math.log10(step)));
    const s = v.toFixed(Math.min(decimals, 10));
    return s === "-0" ? "0" : s;
  }

  function drawGrid() {
    const xStep = niceStep(bounds.xMax - bounds.xMin, width);
    const yStep = niceStep(bounds.yMax - bounds.yMin, height, 50);

    // Сітка
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#eef1f5";
    ctx.beginPath();
    for (let x = Math.ceil(bounds.xMin / xStep) * xStep; x <= bounds.xMax; x += xStep) {
      const px = Math.round(toPx(x)) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let y = Math.ceil(bounds.yMin / yStep) * yStep; y <= bounds.yMax; y += yStep) {
      const py = Math.round(toPy(y)) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();

    // Осі (якщо 0 поза межами — притискаємо до краю)
    const axisPx = Math.round(Math.min(Math.max(toPx(0), 0), width - 1)) + 0.5;
    const axisPy = Math.round(Math.min(Math.max(toPy(0), 0), height - 1)) + 0.5;
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, axisPy);
    ctx.lineTo(width, axisPy);
    ctx.moveTo(axisPx, 0);
    ctx.lineTo(axisPx, height);
    ctx.stroke();

    // Підписи
    ctx.fillStyle = "#475569";
    ctx.font = "11px system-ui, sans-serif";

    ctx.textAlign = "center";
    ctx.textBaseline = axisPy > height - 20 ? "bottom" : "top";
    const labelY = axisPy > height - 20 ? axisPy - 4 : axisPy + 4;
    for (let x = Math.ceil(bounds.xMin / xStep) * xStep; x <= bounds.xMax; x += xStep) {
      if (Math.abs(x) < xStep / 2) continue;
      const px = toPx(x);
      ctx.beginPath();
      ctx.moveTo(px, axisPy - 3);
      ctx.lineTo(px, axisPy + 3);
      ctx.stroke();
      ctx.fillText(formatTick(x, xStep), px, labelY);
    }

    const rightSide = axisPx < 40;
    ctx.textAlign = rightSide ? "left" : "right";
    ctx.textBaseline = "middle";
    const labelX = rightSide ? axisPx + 6 : axisPx - 6;
    for (let y = Math.ceil(bounds.yMin / yStep) * yStep; y <= bounds.yMax; y += yStep) {
      if (Math.abs(y) < yStep / 2) continue;
      const py = toPy(y);
      ctx.beginPath();
      ctx.moveTo(axisPx - 3, py);
      ctx.lineTo(axisPx + 3, py);
      ctx.stroke();
      ctx.fillText(formatTick(y, yStep), labelX, py);
    }

    // Нуль
    if (bounds.xMin <= 0 && bounds.xMax >= 0 && bounds.yMin <= 0 && bounds.yMax >= 0) {
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText("0", axisPx - 4, axisPy + 4);
    }
  }

  function drawFunction(f) {
    ctx.strokeStyle = f.color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.beginPath();

    const step = 0.5; // крок у CSS-пікселях
    const limit = height * 10; // обмежуємо координати, щоб canvas не "ламався"
    let penDown = false;
    let prevPy = null;

    for (let px = 0; px <= width + step; px += step) {
      let y;
      try {
        y = f.fn(fromPx(px));
      } catch {
        y = NaN;
      }
      if (typeof y !== "number" || !Number.isFinite(y)) {
        penDown = false;
        prevPy = null;
        continue;
      }
      let py = toPy(y);

      // Розрив (наприклад, асимптота tan(x) чи 1/x): стрибок з одного краю за межі іншого
      if (prevPy !== null &&
          ((prevPy < 0 && py > height) || (prevPy > height && py < 0))) {
        penDown = false;
      }
      prevPy = py;

      py = Math.max(-limit, Math.min(limit, py));
      if (penDown) {
        ctx.lineTo(px, py);
      } else {
        ctx.moveTo(px, py);
        penDown = true;
      }
    }
    ctx.stroke();
  }

  function draw() {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    drawGrid();
    for (const f of functions) drawFunction(f);
  }

  // ---------- Межі ----------
  boundsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    applyBounds();
  });
  Object.values(inputs).forEach((inp) => inp.addEventListener("change", applyBounds));

  function applyBounds() {
    const v = {};
    for (const [key, inp] of Object.entries(inputs)) {
      const num = parseFloat(inp.value);
      if (!Number.isFinite(num)) {
        boundsError.textContent = "Усі межі мають бути числами.";
        return;
      }
      v[key] = num;
    }
    if (v.xMin >= v.xMax) {
      boundsError.textContent = "x min має бути меншим за x max.";
      return;
    }
    if (v.yMin >= v.yMax) {
      boundsError.textContent = "y min має бути меншим за y max.";
      return;
    }
    boundsError.textContent = "";
    Object.assign(bounds, v);
    draw();
  }

  // ---------- Список функцій ----------
  function renderList() {
    listEl.innerHTML = "";
    for (const f of functions) {
      const li = document.createElement("li");

      const swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.background = f.color;

      const text = document.createElement("span");
      text.className = "formula";
      text.textContent = `y = ${f.formula}`;

      const del = document.createElement("button");
      del.className = "delete-btn";
      del.title = "Видалити";
      del.setAttribute("aria-label", `Видалити ${f.formula}`);
      del.textContent = "×";
      del.addEventListener("click", () => removeFunction(f.id));

      li.append(swatch, text, del);
      listEl.appendChild(li);
    }
    emptyHint.style.display = functions.length ? "none" : "";
  }

  function removeFunction(id) {
    const idx = functions.findIndex((f) => f.id === id);
    if (idx !== -1) functions.splice(idx, 1);
    renderList();
    draw();
  }

  // ---------- Попап ----------
  function openModal() {
    formulaInput.value = "";
    funcError.textContent = "";
    colorInput.value = PALETTE[functions.length % PALETTE.length];
    modal.classList.remove("hidden");
    formulaInput.focus();
  }

  function closeModal() {
    modal.classList.add("hidden");
  }

  addBtn.addEventListener("click", openModal);
  cancelBtn.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.classList.contains("hidden")) closeModal();
  });

  funcForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const formula = formulaInput.value.trim();
    let fn;
    try {
      fn = compileFormula(formula);
    } catch (err) {
      funcError.textContent = err.message;
      return;
    }
    functions.push({ id: nextId++, formula, color: colorInput.value, fn });
    closeModal();
    renderList();
    draw();
  });

  // ---------- Координати під курсором ----------
  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = fromPx(e.clientX - rect.left);
    const y = fromPy(e.clientY - rect.top);
    coordsEl.textContent = `x: ${x.toFixed(2)}   y: ${y.toFixed(2)}`;
  });
  canvas.addEventListener("mouseleave", () => (coordsEl.textContent = ""));

  // ---------- Старт ----------
  window.addEventListener("resize", resize);
  renderList();
  resize();
})();
