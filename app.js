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
