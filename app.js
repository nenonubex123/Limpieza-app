import { createClient } from "[https://esm.sh/@supabase/supabase-js@2.49.4](https://esm.sh/@supabase/supabase-js@2.49.4)

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

const PRES_LABELS = {
  litro_granel: "litro a granel",
  galon: "galón",
  litro_mayor: "litro al mayor",
  unidad: "unidad",
  media_docena: "media docena",
  docena: "docena",
  bulto: "bulto",
};

const state = {
  products: [],
  quotes: [],
  notes: [],
  draft: [],
  queue: JSON.parse(localStorage.getItem("nubex_queue") || "[]"),
};

let supabase = null;

function setStatus(text) {
  document.getElementById("sync-status").textContent = text;
}

function saveQueue() {
  localStorage.setItem("nubex_queue", JSON.stringify(state.queue));
}

function initClient() {
  const url = (localStorage.getItem("sb_url") || "").trim().replace(/\/rest\/v1\/?$/, "");
  const key = (localStorage.getItem("sb_key") || "").trim();
  document.getElementById("sb-url").value = url;
  document.getElementById("sb-key").value = key;
  if (!url || !key) return setStatus("Configura Supabase");
  supabase = createClient(url, key);
  subscribeRealtime();
  syncAll();
}

function subscribeRealtime() {
  if (!supabase) return;
  supabase
    .channel("nubex-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "products" }, pullRemote)
    .on("postgres_changes", { event: "*", schema: "public", table: "quotes" }, pullRemote)
    .on("postgres_changes", { event: "*", schema: "public", table: "delivery_notes" }, pullRemote)
    .subscribe();
}

async function flushQueue() {
  if (!supabase || !navigator.onLine || state.queue.length === 0) return;
  const pending = [];
  for (const op of state.queue) {
    const { error } = await supabase.from(op.table).upsert(op.payload, { onConflict: op.conflict || "id" });
    if (error) pending.push(op);
  }
  state.queue = pending;
  saveQueue();
}

async function pullRemote() {
  if (!supabase || !navigator.onLine) return;
  const [p, q, n] = await Promise.all([
    supabase.from("products").select("*").is("deleted_at", null).order("name"),
    supabase.from("quotes").select("*").is("deleted_at", null).order("created_at", { ascending: false }).limit(50),
    supabase.from("delivery_notes").select("*").order("created_at", { ascending: false }).limit(50),
  ]);
  if (p.error || q.error || n.error) {
    setStatus("Error Supabase");
    return;
  }
  state.products = p.data || [];
  state.quotes = q.data || [];
  state.notes = n.data || [];
  renderAll();
  setStatus(state.queue.length ? `Pendientes: ${state.queue.length}` : "Sincronizado USD");
}

async function syncAll() {
  setStatus("Sincronizando...");
  await flushQueue();
  await pullRemote();
}

function enqueue(table, payload, conflict = "id") {
  state.queue.push({ table, payload: { ...payload, updated_at: new Date().toISOString() }, conflict });
  saveQueue();
  syncAll();
}

function calcTotals() {
  const subtotal = state.draft.reduce((acc, i) => acc + i.qty * i.unit_price_usd, 0);
  const includeIva = document.getElementById("q-iva").checked;
  const iva = includeIva ? +(subtotal * 0.16).toFixed(2) : 0;
  const total = +(subtotal + iva).toFixed(2);
  document.getElementById("totals-line").textContent =
    `Subtotal: $${subtotal.toFixed(2)} USD | IVA: $${iva.toFixed(2)} USD | Total: $${total.toFixed(2)} USD`;
  return { subtotal: +subtotal.toFixed(2), iva, total, includeIva };
}

function renderAll() {
  document.getElementById("products-body").innerHTML = state.products
    .map(
      (p) =>
        `<tr>
          <td>${p.sku}</td>
          <td>${p.name}</td>
          <td>${PRES_LABELS[p.presentation_type] || p.presentation_type}</td>
          <td>$${Number(p.price_usd).toFixed(2)}</td>
          <td>${p.stock}</td>
          <td class="no-print">
            <button onclick="editProduct('${p.sku}')">Editar</button>
            <button class="secondary" onclick="deleteProduct('${p.sku}')">Eliminar</button>
          </td>
        </tr>`
    )
    .join("");

  document.getElementById("q-product").innerHTML = state.products
    .map((p) => `<option value="${p.id}">${p.sku} - ${p.name} ($${Number(p.price_usd).toFixed(2)})</option>`)
    .join("");

  document.getElementById("draft-body").innerHTML = state.draft
    .map(
      (d, idx) =>
        `<tr><td>${d.name}</td><td>${PRES_LABELS[d.presentation_type]}</td><td>${d.qty}</td><td>$${d.unit_price_usd.toFixed(2)}</td><td>$${(d.qty * d.unit_price_usd).toFixed(2)}</td><td><button onclick="removeDraft(${idx})">X</button></td></tr>`
    )
    .join("");

  const rows = [
    ...state.quotes.map((q) => ({ num: q.quote_number, type: "Cotización", client: q.client_name, iva: q.include_iva ? "Sí" : "No", total: q.total_usd, status: q.status })),
    ...state.notes.map((n) => ({ num: n.note_number, type: "Nota Entrega", client: n.client_name, iva: n.include_iva ? "Sí" : "No", total: n.total_usd, status: n.status })),
  ];
  document.getElementById("docs-body").innerHTML = rows
    .map((r) => `<tr><td>${r.num}</td><td>${r.type}</td><td>${r.client}</td><td>${r.iva}</td><td>$${Number(r.total).toFixed(2)}</td><td>${r.status}</td></tr>`)
    .join("");

  calcTotals();
}

window.editProduct = (sku) => {
  const p = state.products.find((item) => item.sku === sku);
  if (!p) return;
  document.getElementById("p-sku").value = p.sku;
  document.getElementById("p-name").value = p.name;
  document.getElementById("p-pres").value = p.presentation_type;
  document.getElementById("p-price").value = p.price_usd;
  document.getElementById("p-stock").value = p.stock;
};

window.deleteProduct = (sku) => {
  if (!confirm(`¿Eliminar el producto ${sku}?`)) return;
  state.products = state.products.filter((item) => item.sku !== sku);
  renderAll();
  enqueue("products", { sku, deleted_at: new Date().toISOString() }, "sku");
};

window.removeDraft = (idx) => {
  state.draft.splice(idx, 1);
  renderAll();
};

document.getElementById("save-config").onclick = () => {
  localStorage.setItem("sb_url", document.getElementById("sb-url").value.trim());
  localStorage.setItem("sb_key", document.getElementById("sb-key").value.trim());
  initClient();
};

document.getElementById("sync-now").onclick = syncAll;
document.getElementById("q-iva").onchange = calcTotals;

document.getElementById("add-product").onclick = () => {
  const payload = {
    sku: document.getElementById("p-sku").value.trim(),
    name: document.getElementById("p-name").value.trim(),
    presentation_type: document.getElementById("p-pres").value,
    price_usd: Number(document.getElementById("p-price").value || 0),
    stock: Number(document.getElementById("p-stock").value || 0),
  };
  if (!payload.sku || !payload.name) return;
  enqueue("products", payload, "sku");
};

document.getElementById("csv-file").onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const lines = text.split(/\r?\n/).filter(Boolean).slice(1);
  for (const line of lines) {
    const [sku, name, presentation_type, price_usd, stock] = line.split(",").map((s) => s.trim());
    if (!sku || !name) continue;
    enqueue("products", {
      sku,
      name,
      presentation_type: PRES_LABELS[presentation_type] ? presentation_type : "unidad",
      price_usd: Number(price_usd || 0),
      stock: Number(stock || 0),
    }, "sku");
  }
};

document.getElementById("add-item").onclick = () => {
  const prod = state.products.find((p) => p.id === document.getElementById("q-product").value);
  if (!prod) return;
  state.draft.push({
    product_id: prod.id,
    name: prod.name,
    presentation_type: document.getElementById("q-pres").value,
    qty: Number(document.getElementById("q-qty").value || 1),
    unit_price_usd: Number(prod.price_usd || 0),
  });
  renderAll();
};

async function createDoc(targetTable) {
  const client_name = document.getElementById("q-client").value.trim();
  if (!client_name || state.draft.length === 0 || !supabase) return;
  const { subtotal, iva, total, includeIva } = calcTotals();
  const payload = {
    client_name,
    status: targetTable === "quotes" ? "draft" : "pending",
    include_iva: includeIva,
    subtotal_usd: subtotal,
    iva_usd: iva,
    total_usd: total,
  };
  const { error } = await supabase.from(targetTable).insert(payload);
  if (!error) {
    state.draft = [];
    await pullRemote();
  }
}

document.getElementById("save-quote").onclick = () => createDoc("quotes");
document.getElementById("convert-note").onclick = () => createDoc("delivery_notes");

window.addEventListener("online", syncAll);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") syncAll();
});
setInterval(syncAll, 20000);

initClient();
