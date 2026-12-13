const API = "";
const $ = s => document.querySelector(s);
const state = {
  token: localStorage.getItem("token") || "",
  user: JSON.parse(localStorage.getItem("user") || "null"),
};

// ===== helpers =====
async function api(path, opts = {}) {
  const headers = opts.headers || {};
  if (state.token) headers.Authorization = "Bearer " + state.token;
  if (!(opts.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const r = await fetch(API + path, { ...opts, headers });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Ошибка");
  return data;
}
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), 3000);
}
function fmtPrice(p, free) {
  if (free) return "Бесплатно";
  if (!p) return "Договорная";
  return p.toLocaleString("ru") + " ₽";
}
function esc(s = "") { return s.replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])); }

// ===== UI state =====
function refreshUI() {
  const logged = !!state.token;
  $("#authBtn").textContent = logged ? `👤 ${state.user?.name || "Профиль"}` : "Войти";
  $("#addBtn").classList.toggle("hidden", !logged);
  $("#myBtn").classList.toggle("hidden", !logged);
}

// ===== list =====
async function loadListings(params = {}) {
  const q = new URLSearchParams(params);
  const items = await api("/api/listings?" + q.toString());
  const el = $("#listings");
  if (!items.length) { el.innerHTML = '<div class="empty">Пока ничего нет. Разместите первое объявление!</div>'; return; }
  el.innerHTML = items.map(l => `
    <div class="lcard" data-id="${l.id}">
      ${l.image ? `<img src="${l.image}" alt="">` : `<div class="no-img">📦</div>`}
      <div class="body">
        <div class="price ${l.is_free ? "free" : ""}">${fmtPrice(l.price, l.is_free)}</div>
        <h3>${esc(l.title)}</h3>
        <div class="meta">${esc(l.city || "—")} · ${esc(l.category || "—")}</div>
      </div>
    </div>
  `).join("");
  el.querySelectorAll(".lcard").forEach(c => c.onclick = () => openView(c.dataset.id));
}

async function openView(id) {
  const l = await api("/api/listings/" + id);
  const mine = state.user && l.user_id === state.user.id;
  const modal = $("#viewModal");
  $("#viewContent").innerHTML = `
    ${l.image ? `<img src="${l.image}" alt="">` : ""}
    <h2>${esc(l.title)}</h2>
    <div style="font-size:24px;font-weight:800;color:${l.is_free ? "#f59e0b" : "var(--accent)"}">
      ${fmtPrice(l.price, l.is_free)}
    </div>
    <p style="color:var(--muted)">${esc(l.description || "")}</p>
    <p style="font-size:13px;color:var(--muted)">
      📍 ${esc(l.city || "—")} · 🏷 ${esc(l.category || "—")}<br>
      👤 ${esc(l.seller_name || "Продавец")}
    </p>
    ${l.phone ? `<a class="contact-btn" style="padding:12px;border-radius:10px;color:#fff;font-weight:700" href="tel:${esc(l.phone)}">📞 ${esc(l.phone)}</a>` : ""}
    ${mine ? `<button class="delete-btn" id="delBtn" style="padding:12px;border-radius:10px;border:none;color:#fff;font-weight:700;cursor:pointer">Удалить объявление</button>` : ""}
    <button class="ghost" id="closeView" style="padding:12px;border-radius:10px;border:1px solid var(--border);background:transparent;color:var(--muted);cursor:pointer">Закрыть</button>
  `;
  modal.classList.remove("hidden");
  $("#closeView").onclick = () => modal.classList.add("hidden");
  if (mine) $("#delBtn").onclick = async () => {
    if (!confirm("Удалить?")) return;
    await api("/api/listings/" + id, { method: "DELETE" });
    modal.classList.add("hidden");
    toast("Удалено");
    loadListings();
  };
}

// ===== auth =====
let isRegister = false;
$("#authBtn").onclick = () => {
  if (state.token) { showProfile(); return; }
  $("#authModal").classList.remove("hidden");
};
$("#closeAuth").onclick = () => $("#authModal").classList.add("hidden");
$("#toggleAuth").onclick = () => {
  isRegister = !isRegister;
  $("#authTitle").textContent = isRegister ? "Регистрация" : "Вход";
  $("#submitAuth").textContent = isRegister ? "Зарегистрироваться" : "Войти";
  document.querySelectorAll(".reg-only").forEach(e => e.classList.toggle("hidden", !isRegister));
};
$("#submitAuth").onclick = async () => {
  try {
    const body = {
      email: $("#email").value.trim(),
      password: $("#password").value,
    };
    if (isRegister) {
      Object.assign(body, {
        name: $("#name").value.trim(),
        phone: $("#phone").value.trim(),
        city: $("#cityInput").value.trim(),
      });
    }
    const data = await api(isRegister ? "/api/register" : "/api/login", {
      method: "POST", body: JSON.stringify(body),
    });
    state.token = data.token; state.user = data.user;
    localStorage.setItem("token", state.token);
    localStorage.setItem("user", JSON.stringify(state.user));
    $("#authModal").classList.add("hidden");
    refreshUI(); toast("Добро пожаловать!");
  } catch (e) { toast(e.message); }
};

function showProfile() {
  $("#viewContent").innerHTML = `
    <h2>Профиль</h2>
    <p style="color:var(--muted)">${esc(state.user.email)}</p>
    <p>👤 ${esc(state.user.name || "—")}</p>
    <p>📞 ${esc(state.user.phone || "—")}</p>
    <p>📍 ${esc(state.user.city || "—")}</p>
    <button id="logoutBtn" class="ghost" style="padding:12px;border-radius:10px;border:1px solid var(--border);background:transparent;color:var(--muted);cursor:pointer">Выйти</button>
  `;
  $("#viewModal").classList.remove("hidden");
  $("#logoutBtn").onclick = () => {
    state.token = ""; state.user = null;
    localStorage.removeItem("token"); localStorage.removeItem("user");
    $("#viewModal").classList.add("hidden");
    refreshUI(); toast("Вы вышли");
  };
}

// ===== add listing =====
$("#addBtn").onclick = () => $("#addModal").classList.remove("hidden");
$("#closeAdd").onclick = () => $("#addModal").classList.add("hidden");
$("#lFree").onchange = e => { $("#lPrice").disabled = e.target.checked; if (e.target.checked) $("#lPrice").value = ""; };

$("#submitListing").onclick = async () => {
  const fd = new FormData();
  fd.append("title", $("#lTitle").value.trim());
  fd.append("description", $("#lDesc").value.trim());
  fd.append("price", $("#lFree").checked ? "0" : ($("#lPrice").value || "0"));
  fd.append("is_free", $("#lFree").checked ? "1" : "0");
  fd.append("category", $("#lCategory").value);
  fd.append("city", $("#lCity").value.trim() || state.user.city || "");
  fd.append("phone", $("#lPhone").value.trim() || state.user.phone || "");
  const img = $("#lImage").files[0];
  if (img) fd.append("image", img);
  try {
    await api("/api/listings", { method: "POST", body: fd });
    $("#addModal").classList.add("hidden");
    ["lTitle","lDesc","lPrice","lCity","lPhone"].forEach(id => $("#"+id).value = "");
    $("#lImage").value = ""; $("#lFree").checked = false; $("#lPrice").disabled = false;
    toast("Объявление опубликовано!");
    loadListings();
  } catch (e) { toast(e.message); }
};

// ===== my =====
$("#myBtn").onclick = async () => {
  const items = await api("/api/my");
  if (!items.length) return toast("У вас пока нет объявлений");
  $("#viewContent").innerHTML = `<h2>Мои объявления</h2>` + items.map(l => `
    <div style="display:flex;gap:10px;padding:10px;border-bottom:1px solid var(--border);cursor:pointer" onclick="window.__open(${l.id})">
      ${l.image ? `<img src="${l.image}" style="width:60px;height:60px;object-fit:cover;border-radius:8px">` : ""}
      <div><b>${esc(l.title)}</b><br><span style="color:var(--accent)">${fmtPrice(l.price, l.is_free)}</span></div>
    </div>
  `).join("");
  window.__open = openView;
  $("#viewModal").classList.remove("hidden");
};

// ===== search =====
$("#searchBtn").onclick = () => {
  loadListings({
    q: $("#q").value.trim(),
    city: $("#city").value.trim(),
    category: $("#category").value,
    free: $("#freeOnly").checked ? "1" : "",
  });
};
$("#q").onkeydown = e => { if (e.key === "Enter") $("#searchBtn").click(); };

// ===== support =====
$("#supportBtn").onclick = () => {
  $("#viewContent").innerHTML = `
    <h2>💚 Поддержать проект</h2>
    <p>Сайт живёт за счёт таких людей, как ты. Спасибо!</p>
    <p style="font-size:20px;font-weight:800">Перевод по номеру:</p>
    <p style="font-size:24px;font-weight:800;color:var(--accent)">+7 917 605-65-98</p>
    <p style="color:var(--muted);font-size:13px">Открой приложение банка → перевод по номеру телефона → СБП → введи номер. Можно отправить любую сумму.</p>
    <a href="tel:+79176056598" class="contact-btn" style="padding:12px;border-radius:10px;color:#fff;font-weight:700;text-align:center;text-decoration:none">📞 Позвонить / скопировать</a>
    <button id="copyPhone" class="ghost" style="padding:12px;border-radius:10px;border:1px solid var(--border);background:transparent;color:var(--muted);cursor:pointer">Скопировать номер</button>
    <button id="closeView2" class="ghost" style="padding:12px;border-radius:10px;border:1px solid var(--border);background:transparent;color:var(--muted);cursor:pointer">Закрыть</button>
  `;
  $("#viewModal").classList.remove("hidden");
  $("#closeView2").onclick = () => $("#viewModal").classList.add("hidden");
  $("#copyPhone").onclick = () => {
    navigator.clipboard.writeText("+79176056598").then(() => toast("Номер скопирован 📋"));
  };
};

$("#logo").onclick = () => { $("#viewModal").classList.add("hidden"); loadListings(); };

// ===== init =====
refreshUI();
loadListings();