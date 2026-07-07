/* ============================================================
   نظام إدارة تكاليف المطعم والهدر
   يعمل بالكامل داخل المتصفح (localStorage) بدون أي خادم أو داتا بيس
   ============================================================ */

/* ---------------------------------------------------------
   1) طبقة التخزين (Storage Layer)
   --------------------------------------------------------- */
const STORAGE_KEY = "restaurantAppData_v1";

function defaultState(){
  return {
    settings:{
      restaurantName:"مطعمي",
      logo:"",
      currentUser:"المستخدم",
      expiryAlertDays:7,
      darkMode:false
    },
    materials:[],   // {id,name,supplier,unit,stock,avgCost,lastPrice,lastPurchaseDate,minAlert,maxAlert,location}
    recipes:[],     // {id,name,sellPrice,items:[{materialId,qty}]}
    waste:[],       // {id,materialId,qty,reason,employee,date,time,cost}
    production:[],  // {id,recipeId,qty,date,time}
    sales:[],       // {id,recipeId,qty,date,time,sellPrice,cost,revenue,profit}
    invLog:[],      // {id,type,materialId,qtyBefore,qtyAfter,user,datetime,notes}
    batches:[],     // {id,materialId,batchNo,supplier,prodDate,expiryDate,qty}
    counts:[]       // {id,date,items:[{materialId,recorded,actual,diff,diffValue,reason}]}
  };
}

let state = loadState();

function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return defaultState();
    const parsed = JSON.parse(raw);
    // دمج مع القيم الافتراضية لضمان توفر كل الحقول حتى بعد تحديثات مستقبلية
    return Object.assign(defaultState(), parsed);
  }catch(e){
    console.error("تعذر قراءة البيانات المحفوظة، سيتم البدء ببيانات فارغة", e);
    return defaultState();
  }
}

function saveState(){
  try{
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }catch(e){
    alert("تعذر حفظ البيانات في المتصفح. قد تكون مساحة التخزين ممتلئة.");
    console.error(e);
  }
}

/* ---------------------------------------------------------
   2) أدوات مساعدة عامة (Utilities)
   --------------------------------------------------------- */
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,8); }
function todayStr(){ return new Date().toISOString().slice(0,10); }
function nowTimeStr(){ return new Date().toTimeString().slice(0,5); }
function nowDateTimeStr(){ return new Date().toLocaleString("ar-EG"); }
function num(v){ const n = parseFloat(v); return isNaN(n) ? 0 : n; }
function money(v){ return num(v).toLocaleString("ar-EG",{maximumFractionDigits:2}) + " ﷼"; }
function pct(v){ return num(v).toFixed(1) + "%"; }

function toast(msg, type="ok"){
  let box = document.getElementById("toastBox");
  if(!box){
    box = document.createElement("div");
    box.id = "toastBox";
    box.style.cssText = "position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:999;display:flex;flex-direction:column;gap:8px;align-items:center;";
    document.body.appendChild(box);
  }
  const el = document.createElement("div");
  el.textContent = msg;
  el.style.cssText = `padding:10px 18px;border-radius:8px;color:#fff;font-size:14px;box-shadow:0 4px 14px rgba(0,0,0,.25);
    background:${type==="error"?"#e0483e":type==="warn"?"#e7a13c":"#2fa86b"};`;
  box.appendChild(el);
  setTimeout(()=>el.remove(), 2600);
}

function findMaterial(id){ return state.materials.find(m=>m.id===id); }
function findRecipe(id){ return state.recipes.find(r=>r.id===id); }

/* تسجيل حركة مخزون */
function logMovement(type, materialId, qtyBefore, qtyAfter, notes=""){
  state.invLog.unshift({
    id:uid(), type, materialId, qtyBefore, qtyAfter,
    user: state.settings.currentUser || "غير محدد",
    datetime: nowDateTimeStr(), notes
  });
}

/* تحديث رصيد مادة + متوسط التكلفة عند الشراء (Weighted Average Cost) */
function applyPurchase(material, qty, price){
  const before = material.stock;
  const oldValue = material.stock * material.avgCost;
  const newValue = qty * price;
  material.stock = +(material.stock + qty).toFixed(4);
  material.avgCost = material.stock > 0 ? +((oldValue+newValue)/material.stock).toFixed(4) : price;
  material.lastPrice = price;
  material.lastPurchaseDate = todayStr();
  logMovement("purchase", material.id, before, material.stock, `شراء ${qty} ${material.unit} بسعر ${price}`);
}

/* حساب تكلفة وصفة معينة بناءً على أسعار المواد الحالية */
function recipeCost(recipe){
  return recipe.items.reduce((sum,it)=>{
    const m = findMaterial(it.materialId);
    return sum + (m ? m.avgCost*num(it.qty) : 0);
  },0);
}

/* ---------------------------------------------------------
   3) التنقل بين الصفحات (Navigation)
   --------------------------------------------------------- */
const pageRenderers = {
  dashboard: renderDashboard,
  materials: renderMaterials,
  recipes: renderRecipes,
  waste: renderWaste,
  production: renderProduction,
  sales: renderSales,
  inventory: renderInventoryPage,
  batches: renderBatches,
  reports: renderReportsFilters,
  settings: loadSettingsForm
};

function goToPage(name){
  document.querySelectorAll(".sidebar li").forEach(li=>li.classList.toggle("active", li.dataset.page===name));
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active", p.id==="page-"+name));
  if(pageRenderers[name]) pageRenderers[name]();
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("overlay").classList.remove("show");
  window.scrollTo(0,0);
}

document.querySelectorAll(".sidebar li").forEach(li=>{
  li.addEventListener("click", ()=>goToPage(li.dataset.page));
});

document.getElementById("btnMenu").addEventListener("click", ()=>{
  document.getElementById("sidebar").classList.toggle("open");
  document.getElementById("overlay").classList.toggle("show");
});
document.getElementById("overlay").addEventListener("click", ()=>{
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("overlay").classList.remove("show");
});

/* الوضع الليلي */
document.getElementById("btnDark").addEventListener("click", ()=>{
  state.settings.darkMode = !state.settings.darkMode;
  applyDarkMode();
  saveState();
});
function applyDarkMode(){
  document.body.classList.toggle("dark", !!state.settings.darkMode);
}

/* ---------------------------------------------------------
   4) نافذة منبثقة عامة (Modal helpers)
   --------------------------------------------------------- */
function openModal(title, bodyHtml){
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = bodyHtml;
  document.getElementById("modalBack").classList.remove("hidden");
}
function closeModal(){
  document.getElementById("modalBack").classList.add("hidden");
}
document.getElementById("modalBack").addEventListener("click", (e)=>{
  if(e.target.id==="modalBack") closeModal();
});

/* ============================================================
   5) المواد الخام (Materials)
   ============================================================ */
function renderMaterials(){
  const tbody = document.querySelector("#tblMaterials tbody");
  const q = (document.getElementById("searchMaterials").value||"").trim().toLowerCase();
  tbody.innerHTML = "";
  state.materials
    .filter(m=>m.name.toLowerCase().includes(q))
    .forEach(m=>{
      const tr = document.createElement("tr");
      const low = m.stock <= num(m.minAlert);
      tr.innerHTML = `
        <td>${m.name}</td>
        <td>${m.supplier||"-"}</td>
        <td>${m.unit}</td>
        <td>${low?'<span class="badge danger">':''}${m.stock}${low?'</span>':''}</td>
        <td>${money(m.avgCost)}</td>
        <td>${money(m.lastPrice)}</td>
        <td>${m.lastPurchaseDate||"-"}</td>
        <td>${m.minAlert}</td>
        <td>${m.maxAlert||"-"}</td>
        <td>${m.location||"-"}</td>
        <td>
          <button class="btn small" onclick="openPurchaseModal('${m.id}')">شراء/تزويد</button>
          <button class="btn small" onclick="openMaterialModal('${m.id}')">تعديل</button>
          <button class="btn small danger" onclick="deleteMaterial('${m.id}')">حذف</button>
        </td>`;
      tbody.appendChild(tr);
    });
}
document.getElementById("searchMaterials").addEventListener("input", renderMaterials);

function openMaterialModal(id){
  const m = id ? findMaterial(id) : null;
  openModal(m?"تعديل مادة":"إضافة مادة جديدة", `
    <div class="form-grid">
      <label class="full">اسم المادة
        <input id="mf_name" type="text" value="${m?m.name:""}">
      </label>
      <label>المورد
        <input id="mf_supplier" type="text" value="${m?m.supplier||"":""}">
      </label>
      <label>وحدة القياس
        <select id="mf_unit">
          ${["كيلوجرام","جرام","لتر","مليلتر","حبة","كرتونة","علبة"].map(u=>`<option ${m&&m.unit===u?"selected":""}>${u}</option>`).join("")}
        </select>
      </label>
      <label>الكمية الحالية (مخزون ابتدائي)
        <input id="mf_stock" type="number" step="any" value="${m?m.stock:0}" ${m?"disabled":""}>
      </label>
      <label>سعر الشراء الأخير (لكل وحدة)
        <input id="mf_price" type="number" step="any" value="${m?m.lastPrice||0:0}">
      </label>
      <label>حد أدنى للتنبيه
        <input id="mf_min" type="number" step="any" value="${m?m.minAlert||0:0}">
      </label>
      <label>حد أقصى (اختياري)
        <input id="mf_max" type="number" step="any" value="${m?m.maxAlert||"":""}">
      </label>
      <label>موقع التخزين
        <input id="mf_location" type="text" placeholder="ثلاجة / فريزر / مستودع" value="${m?m.location||"":""}">
      </label>
    </div>
    <p class="hint">${m?"لتحديث الكمية استخدم زر «شراء/تزويد» من الجدول للحفاظ على دقة متوسط التكلفة.":""}</p>
    <div class="btn-row">
      <button class="btn primary" onclick="saveMaterial(${m?`'${m.id}'`:"null"})">حفظ</button>
      <button class="btn" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}

function saveMaterial(id){
  const name = document.getElementById("mf_name").value.trim();
  if(!name){ toast("الرجاء إدخال اسم المادة","error"); return; }
  const unit = document.getElementById("mf_unit").value;
  const price = num(document.getElementById("mf_price").value);
  const minAlert = num(document.getElementById("mf_min").value);
  const maxAlert = document.getElementById("mf_max").value;
  const location = document.getElementById("mf_location").value.trim();
  const supplier = document.getElementById("mf_supplier").value.trim();

  if(id){
    const m = findMaterial(id);
    m.name=name; m.unit=unit; m.lastPrice=price; m.minAlert=minAlert;
    m.maxAlert=maxAlert?num(maxAlert):null; m.location=location; m.supplier=supplier;
  }else{
    const stock = num(document.getElementById("mf_stock").value);
    const material = {
      id:uid(), name, supplier, unit, stock,
      avgCost: price, lastPrice: price, lastPurchaseDate: stock>0?todayStr():null,
      minAlert, maxAlert: maxAlert?num(maxAlert):null, location
    };
    state.materials.push(material);
    if(stock>0) logMovement("purchase", material.id, 0, stock, "رصيد افتتاحي");
  }
  saveState();
  closeModal();
  renderMaterials();
  toast("تم حفظ المادة بنجاح");
}

function deleteMaterial(id){
  if(!confirm("هل أنت متأكد من حذف هذه المادة؟ سيؤثر ذلك على الوصفات المرتبطة بها.")) return;
  state.materials = state.materials.filter(m=>m.id!==id);
  saveState();
  renderMaterials();
  toast("تم الحذف","warn");
}

/* شراء / تزويد مادة موجودة */
function openPurchaseModal(id){
  const m = findMaterial(id);
  openModal("شراء / تزويد: "+m.name, `
    <div class="form-grid">
      <label>الكمية المشتراة (${m.unit})
        <input id="pf_qty" type="number" step="any" value="0">
      </label>
      <label>سعر الوحدة
        <input id="pf_price" type="number" step="any" value="${m.lastPrice}">
      </label>
      <label>تاريخ الشراء
        <input id="pf_date" type="date" value="${todayStr()}">
      </label>
      <label>المورد
        <input id="pf_supplier" type="text" value="${m.supplier||""}">
      </label>
    </div>
    <div class="btn-row">
      <button class="btn primary" onclick="confirmPurchase('${m.id}')">تأكيد الشراء</button>
      <button class="btn" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}
function confirmPurchase(id){
  const m = findMaterial(id);
  const qty = num(document.getElementById("pf_qty").value);
  const price = num(document.getElementById("pf_price").value);
  if(qty<=0){ toast("أدخل كمية صحيحة","error"); return; }
  m.supplier = document.getElementById("pf_supplier").value.trim()||m.supplier;
  applyPurchase(m, qty, price);
  saveState();
  closeModal();
  renderMaterials();
  toast("تم تسجيل الشراء وتحديث المخزون");
}

/* ============================================================
   6) الوصفات (Recipes) - تكلفة المنتجات
   ============================================================ */
function renderRecipes(){
  const tbody = document.querySelector("#tblRecipes tbody");
  const q = (document.getElementById("searchRecipes").value||"").trim().toLowerCase();
  tbody.innerHTML = "";
  state.recipes.filter(r=>r.name.toLowerCase().includes(q)).forEach(r=>{
    const cost = recipeCost(r);
    const profit = num(r.sellPrice) - cost;
    const marginPct = r.sellPrice>0 ? (profit/r.sellPrice*100) : 0;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${r.name}</td>
      <td>${money(r.sellPrice)}</td>
      <td>${money(cost)}</td>
      <td style="color:${profit>=0?'var(--ok)':'var(--danger)'}">${money(profit)}</td>
      <td>${pct(marginPct)}</td>
      <td>
        <button class="btn small" onclick="openRecipeModal('${r.id}')">تعديل</button>
        <button class="btn small danger" onclick="deleteRecipe('${r.id}')">حذف</button>
      </td>`;
    tbody.appendChild(tr);
  });
}
document.getElementById("searchRecipes").addEventListener("input", renderRecipes);

let tempRecipeItems = [];

function openRecipeModal(id){
  const r = id ? findRecipe(id) : null;
  tempRecipeItems = r ? JSON.parse(JSON.stringify(r.items)) : [];
  openModal(r?"تعديل وصفة":"إضافة وصفة جديدة", `
    <div class="form-grid">
      <label class="full">اسم المنتج
        <input id="rf_name" type="text" value="${r?r.name:""}">
      </label>
      <label>سعر البيع
        <input id="rf_price" type="number" step="any" value="${r?r.sellPrice:0}">
      </label>
      <label>التكلفة المقدرة الآن
        <input id="rf_costPreview" type="text" value="0" disabled>
      </label>
    </div>
    <h3>مكونات الوصفة</h3>
    <div id="ingredientsList"></div>
    <button class="btn small" onclick="addIngredientRow()">+ إضافة مكوّن</button>
    <div class="btn-row">
      <button class="btn primary" onclick="saveRecipe(${r?`'${r.id}'`:"null"})">حفظ الوصفة</button>
      <button class="btn" onclick="closeModal()">إلغاء</button>
    </div>
  `);
  renderIngredientRows();
}

function materialOptions(selectedId){
  return state.materials.map(m=>`<option value="${m.id}" ${m.id===selectedId?"selected":""}>${m.name} (${m.unit})</option>`).join("");
}

function renderIngredientRows(){
  const wrap = document.getElementById("ingredientsList");
  wrap.innerHTML = "";
  tempRecipeItems.forEach((it,idx)=>{
    const div = document.createElement("div");
    div.className="ingredient-row";
    div.innerHTML = `
      <select onchange="updateIngredient(${idx},'materialId',this.value)">
        <option value="">اختر المادة</option>
        ${materialOptions(it.materialId)}
      </select>
      <input type="number" step="any" placeholder="الكمية" value="${it.qty||""}" onchange="updateIngredient(${idx},'qty',this.value)">
      <button class="btn small danger" onclick="removeIngredient(${idx})">✕</button>
    `;
    wrap.appendChild(div);
  });
  updateCostPreview();
}
function addIngredientRow(){
  tempRecipeItems.push({materialId:"", qty:0});
  renderIngredientRows();
}
function removeIngredient(idx){
  tempRecipeItems.splice(idx,1);
  renderIngredientRows();
}
function updateIngredient(idx, field, val){
  tempRecipeItems[idx][field] = field==="qty" ? num(val) : val;
  updateCostPreview();
}
function updateCostPreview(){
  const cost = tempRecipeItems.reduce((s,it)=>{
    const m = findMaterial(it.materialId);
    return s + (m?m.avgCost*num(it.qty):0);
  },0);
  const el = document.getElementById("rf_costPreview");
  if(el) el.value = money(cost);
}

function saveRecipe(id){
  const name = document.getElementById("rf_name").value.trim();
  if(!name){ toast("أدخل اسم المنتج","error"); return; }
  const sellPrice = num(document.getElementById("rf_price").value);
  const items = tempRecipeItems.filter(it=>it.materialId && it.qty>0);
  if(id){
    const r = findRecipe(id);
    r.name=name; r.sellPrice=sellPrice; r.items=items;
  }else{
    state.recipes.push({id:uid(), name, sellPrice, items});
  }
  saveState();
  closeModal();
  renderRecipes();
  toast("تم حفظ الوصفة");
}
function deleteRecipe(id){
  if(!confirm("حذف هذه الوصفة؟")) return;
  state.recipes = state.recipes.filter(r=>r.id!==id);
  saveState();
  renderRecipes();
  toast("تم الحذف","warn");
}

/* ============================================================
   7) الهدر (Waste)
   ============================================================ */
function renderWaste(){
  const tbody = document.querySelector("#tblWaste tbody");
  const from = document.getElementById("wasteFrom").value;
  const to = document.getElementById("wasteTo").value;
  const matFilter = document.getElementById("wasteMaterialFilter").value;

  const sel = document.getElementById("wasteMaterialFilter");
  if(sel.options.length<=1){
    sel.innerHTML = '<option value="">كل المواد</option>' + materialOptions();
  }

  tbody.innerHTML = "";
  state.waste
    .filter(w=> (!from||w.date>=from) && (!to||w.date<=to) && (!matFilter||w.materialId===matFilter))
    .forEach(w=>{
      const m = findMaterial(w.materialId);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${m?m.name:"مادة محذوفة"}</td>
        <td>${w.qty} ${m?m.unit:""}</td>
        <td>${w.reason}</td>
        <td>${w.employee}</td>
        <td>${w.date}</td>
        <td>${w.time}</td>
        <td>${money(w.cost)}</td>
        <td><button class="btn small danger" onclick="deleteWaste('${w.id}')">حذف</button></td>`;
      tbody.appendChild(tr);
    });
}

function openWasteModal(){
  openModal("تسجيل هدر", `
    <div class="form-grid">
      <label class="full">المادة
        <select id="wf_material">${materialOptions()}</select>
      </label>
      <label>الكمية
        <input id="wf_qty" type="number" step="any" value="0">
      </label>
      <label>السبب
        <select id="wf_reason">
          <option>انتهاء صلاحية</option>
          <option>خطأ تحضير</option>
          <option>سقوط / كسر</option>
          <option>تلف تخزين</option>
          <option>إرجاع من الزبون</option>
          <option>أخرى</option>
        </select>
      </label>
      <label>الموظف
        <input id="wf_employee" type="text" value="${state.settings.currentUser||""}">
      </label>
      <label>التاريخ
        <input id="wf_date" type="date" value="${todayStr()}">
      </label>
      <label>الوقت
        <input id="wf_time" type="time" value="${nowTimeStr()}">
      </label>
    </div>
    <div class="btn-row">
      <button class="btn primary" onclick="saveWaste()">حفظ</button>
      <button class="btn" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}
function saveWaste(){
  const materialId = document.getElementById("wf_material").value;
  const qty = num(document.getElementById("wf_qty").value);
  const m = findMaterial(materialId);
  if(!m || qty<=0){ toast("اختر مادة وكمية صحيحة","error"); return; }
  const cost = qty*m.avgCost;
  const before = m.stock;
  m.stock = +(m.stock - qty).toFixed(4);
  logMovement("waste", m.id, before, m.stock, "تسجيل هدر");

  state.waste.unshift({
    id:uid(), materialId, qty,
    reason: document.getElementById("wf_reason").value,
    employee: document.getElementById("wf_employee").value.trim(),
    date: document.getElementById("wf_date").value,
    time: document.getElementById("wf_time").value,
    cost
  });
  saveState();
  closeModal();
  renderWaste();
  toast("تم تسجيل الهدر وخصمه من المخزون","warn");
}
function deleteWaste(id){
  if(!confirm("حذف سجل الهدر هذا؟ (لن يُعاد المخزون تلقائيًا)")) return;
  state.waste = state.waste.filter(w=>w.id!==id);
  saveState();
  renderWaste();
}

/* ============================================================
   8) الإنتاج (Production)
   ============================================================ */
function renderProduction(){
  const tbody = document.querySelector("#tblProduction tbody");
  tbody.innerHTML = "";
  state.production.forEach(p=>{
    const r = findRecipe(p.recipeId);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${r?r.name:"منتج محذوف"}</td>
      <td>${p.qty}</td>
      <td>${p.date}</td>
      <td>${p.time}</td>
      <td><button class="btn small danger" onclick="deleteProduction('${p.id}')">حذف</button></td>`;
    tbody.appendChild(tr);
  });
}
function openProductionModal(){
  openModal("تسجيل إنتاج", `
    <div class="form-grid">
      <label class="full">المنتج
        <select id="pf_recipe">${state.recipes.map(r=>`<option value="${r.id}">${r.name}</option>`).join("")}</select>
      </label>
      <label>الكمية المنتجة
        <input id="pf_qty" type="number" step="any" value="0">
      </label>
      <label>التاريخ
        <input id="pf_date" type="date" value="${todayStr()}">
      </label>
      <label>الوقت
        <input id="pf_time" type="time" value="${nowTimeStr()}">
      </label>
    </div>
    <p class="hint">سيتم خصم المواد الخام المطلوبة تلقائيًا من المخزون حسب الوصفة.</p>
    <div class="btn-row">
      <button class="btn primary" onclick="saveProduction()">حفظ</button>
      <button class="btn" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}
function saveProduction(){
  const recipeId = document.getElementById("pf_recipe").value;
  const qty = num(document.getElementById("pf_qty").value);
  const r = findRecipe(recipeId);
  if(!r || qty<=0){ toast("اختر منتجًا وكمية صحيحة","error"); return; }

  r.items.forEach(it=>{
    const m = findMaterial(it.materialId);
    if(!m) return;
    const needed = num(it.qty)*qty;
    const before = m.stock;
    m.stock = +(m.stock - needed).toFixed(4);
    logMovement("production", m.id, before, m.stock, `إنتاج ${qty} من ${r.name}`);
  });

  state.production.unshift({
    id:uid(), recipeId, qty,
    date: document.getElementById("pf_date").value,
    time: document.getElementById("pf_time").value
  });
  saveState();
  closeModal();
  renderProduction();
  toast("تم تسجيل الإنتاج وخصم المواد الخام");
}
function deleteProduction(id){
  if(!confirm("حذف سجل الإنتاج هذا؟ (لن تُعاد المواد تلقائيًا للمخزون)")) return;
  state.production = state.production.filter(p=>p.id!==id);
  saveState();
  renderProduction();
}

/* ============================================================
   9) المبيعات (Sales)
   ============================================================ */
function renderSales(){
  const tbody = document.querySelector("#tblSales tbody");
  const from = document.getElementById("salesFrom").value;
  const to = document.getElementById("salesTo").value;
  tbody.innerHTML = "";
  state.sales
    .filter(s=>(!from||s.date>=from)&&(!to||s.date<=to))
    .forEach(s=>{
      const r = findRecipe(s.recipeId);
      const marginPct = s.revenue>0 ? (s.profit/s.revenue*100) : 0;
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${r?r.name:"منتج محذوف"}</td>
        <td>${s.qty}</td>
        <td>${money(s.revenue)}</td>
        <td>${money(s.cost)}</td>
        <td style="color:${s.profit>=0?'var(--ok)':'var(--danger)'}">${money(s.profit)}</td>
        <td>${pct(marginPct)}</td>
        <td>${s.date}</td>
        <td><button class="btn small danger" onclick="deleteSale('${s.id}')">حذف</button></td>`;
      tbody.appendChild(tr);
    });
}
function openSaleModal(){
  openModal("تسجيل عملية بيع", `
    <div class="form-grid">
      <label class="full">المنتج
        <select id="sf_recipe">${state.recipes.map(r=>`<option value="${r.id}">${r.name}</option>`).join("")}</select>
      </label>
      <label>الكمية المباعة
        <input id="sf_qty" type="number" step="any" value="1">
      </label>
      <label>التاريخ
        <input id="sf_date" type="date" value="${todayStr()}">
      </label>
    </div>
    <div class="btn-row">
      <button class="btn primary" onclick="saveSale()">حفظ</button>
      <button class="btn" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}
function saveSale(){
  const recipeId = document.getElementById("sf_recipe").value;
  const qty = num(document.getElementById("sf_qty").value);
  const r = findRecipe(recipeId);
  if(!r || qty<=0){ toast("اختر منتجًا وكمية صحيحة","error"); return; }
  const unitCost = recipeCost(r);
  const revenue = qty*r.sellPrice;
  const cost = qty*unitCost;
  state.sales.unshift({
    id:uid(), recipeId, qty,
    date: document.getElementById("sf_date").value,
    time: nowTimeStr(),
    sellPrice:r.sellPrice, cost, revenue, profit: revenue-cost
  });
  saveState();
  closeModal();
  renderSales();
  toast("تم تسجيل عملية البيع");
}
function deleteSale(id){
  if(!confirm("حذف عملية البيع هذه؟")) return;
  state.sales = state.sales.filter(s=>s.id!==id);
  saveState();
  renderSales();
}

/* ============================================================
   10) المخزون (Inventory: stock / movements / count)
   ============================================================ */
document.querySelectorAll(".tab-btn").forEach(btn=>{
  btn.addEventListener("click", ()=>{
    document.querySelectorAll(".tab-btn").forEach(b=>b.classList.toggle("active", b===btn));
    document.querySelectorAll(".tab-content").forEach(c=>c.classList.toggle("active", c.id==="tab-"+btn.dataset.tab));
  });
});

function renderInventoryPage(){
  renderStock();
  renderMovements();
  renderCountForm();
  renderCountHistory();
}

function renderStock(){
  const tbody = document.querySelector("#tblStock tbody");
  tbody.innerHTML = "";
  state.materials.forEach(m=>{
    const low = m.stock <= num(m.minAlert);
    const value = m.stock*m.avgCost;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${m.name}</td>
      <td>${m.stock} ${m.unit}</td>
      <td>${money(m.avgCost)}</td>
      <td>${money(value)}</td>
      <td>${m.minAlert}</td>
      <td>${low?'<span class="badge danger">منخفض</span>':'<span class="badge ok">جيد</span>'}</td>`;
    tbody.appendChild(tr);
  });
}

function renderMovements(){
  const tbody = document.querySelector("#tblMovements tbody");
  const typeFilter = document.getElementById("movTypeFilter").value;
  const typeLabels = {purchase:"شراء", production:"إنتاج", waste:"هدر", count:"جرد"};
  tbody.innerHTML = "";
  state.invLog
    .filter(l=>!typeFilter||l.type===typeFilter)
    .slice(0,300)
    .forEach(l=>{
      const m = findMaterial(l.materialId);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${typeLabels[l.type]||l.type}</td>
        <td>${m?m.name:"مادة محذوفة"}</td>
        <td>${l.qtyBefore}</td>
        <td>${l.qtyAfter}</td>
        <td>${l.user}</td>
        <td>${l.datetime}</td>
        <td>${l.notes||""}</td>`;
      tbody.appendChild(tr);
    });
}

/* ---- الجرد (Stock Count / Audit) ---- */
let currentCountDraft = null;

function startNewCount(){
  currentCountDraft = state.materials.map(m=>({
    materialId:m.id, recorded:m.stock, actual:m.stock, diff:0, diffValue:0, reason:""
  }));
  document.getElementById("btnSaveCount").classList.remove("hidden");
  renderCountForm();
}
function renderCountForm(){
  const tbody = document.querySelector("#tblCountForm tbody");
  tbody.innerHTML = "";
  if(!currentCountDraft) return;
  currentCountDraft.forEach((row,idx)=>{
    const m = findMaterial(row.materialId);
    if(!m) return;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${m.name}</td>
      <td>${row.recorded}</td>
      <td><input type="number" step="any" value="${row.actual}" style="width:100px" onchange="updateCountRow(${idx},this.value)"></td>
      <td id="cdiff_${idx}">${row.diff}</td>
      <td id="cval_${idx}">${money(row.diffValue)}</td>
      <td><input type="text" placeholder="سبب الفرق (اختياري)" style="width:140px" onchange="currentCountDraft[${idx}].reason=this.value"></td>`;
    tbody.appendChild(tr);
  });
}
function updateCountRow(idx, val){
  const row = currentCountDraft[idx];
  const m = findMaterial(row.materialId);
  row.actual = num(val);
  row.diff = +(row.actual - row.recorded).toFixed(4);
  row.diffValue = +(row.diff*(m?m.avgCost:0)).toFixed(2);
  document.getElementById("cdiff_"+idx).textContent = row.diff;
  document.getElementById("cval_"+idx).textContent = money(row.diffValue);
}
function saveCount(){
  if(!currentCountDraft){ toast("ابدأ جردًا جديدًا أولًا","error"); return; }
  currentCountDraft.forEach(row=>{
    const m = findMaterial(row.materialId);
    if(!m) return;
    const before = m.stock;
    m.stock = row.actual;
    logMovement("count", m.id, before, m.stock, row.reason?`فرق جرد: ${row.reason}`:"تسوية جرد");
  });
  state.counts.unshift({id:uid(), date:todayStr(), items:currentCountDraft});
  currentCountDraft = null;
  document.getElementById("btnSaveCount").classList.add("hidden");
  saveState();
  renderInventoryPage();
  toast("تم حفظ الجرد وتحديث المخزون");
}
function renderCountHistory(){
  const tbody = document.querySelector("#tblCountHistory tbody");
  tbody.innerHTML = "";
  state.counts.forEach(c=>{
    const totalDiff = c.items.reduce((s,i)=>s+i.diffValue,0);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${c.date}</td>
      <td>${c.items.length}</td>
      <td style="color:${totalDiff>=0?'var(--ok)':'var(--danger)'}">${money(totalDiff)}</td>
      <td><button class="btn small" onclick="viewCount('${c.id}')">عرض</button></td>`;
    tbody.appendChild(tr);
  });
}
function viewCount(id){
  const c = state.counts.find(x=>x.id===id);
  if(!c) return;
  const rows = c.items.map(i=>{
    const m = findMaterial(i.materialId);
    return `<tr><td>${m?m.name:"-"}</td><td>${i.recorded}</td><td>${i.actual}</td><td>${i.diff}</td><td>${money(i.diffValue)}</td><td>${i.reason||"-"}</td></tr>`;
  }).join("");
  openModal("تفاصيل جرد "+c.date, `
    <div class="table-wrap"><table>
      <thead><tr><th>المادة</th><th>مسجل</th><th>فعلي</th><th>الفرق</th><th>القيمة</th><th>السبب</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="btn-row"><button class="btn" onclick="closeModal()">إغلاق</button></div>
  `);
}

/* ============================================================
   11) الصلاحية والدفعات (Batches)
   ============================================================ */
function batchStatus(b){
  const today = new Date(todayStr());
  const exp = new Date(b.expiryDate);
  const days = Math.round((exp-today)/86400000);
  if(days<0) return {label:"منتهية", cls:"danger"};
  if(days<=num(state.settings.expiryAlertDays)) return {label:`تنتهي خلال ${days} يوم`, cls:"warn"};
  return {label:"سليمة", cls:"ok"};
}
function renderBatches(){
  const tbody = document.querySelector("#tblBatches tbody");
  tbody.innerHTML = "";
  state.batches.forEach(b=>{
    const m = findMaterial(b.materialId);
    const st = batchStatus(b);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${m?m.name:"-"}</td>
      <td>${b.batchNo}</td>
      <td>${b.supplier||"-"}</td>
      <td>${b.prodDate||"-"}</td>
      <td>${b.expiryDate}</td>
      <td>${b.qty}</td>
      <td><span class="badge ${st.cls}">${st.label}</span></td>
      <td><button class="btn small danger" onclick="deleteBatch('${b.id}')">حذف</button></td>`;
    tbody.appendChild(tr);
  });
}
function openBatchModal(){
  openModal("إضافة دفعة (Batch)", `
    <div class="form-grid">
      <label class="full">المادة
        <select id="bf_material">${materialOptions()}</select>
      </label>
      <label>رقم التشغيلة</label><input id="bf_no" type="text">
      <label>المورد</label><input id="bf_supplier" type="text">
      <label>تاريخ الإنتاج</label><input id="bf_prod" type="date">
      <label>تاريخ الانتهاء</label><input id="bf_exp" type="date">
      <label>الكمية</label><input id="bf_qty" type="number" step="any" value="0">
    </div>
    <div class="btn-row">
      <button class="btn primary" onclick="saveBatch()">حفظ</button>
      <button class="btn" onclick="closeModal()">إلغاء</button>
    </div>
  `);
}
function saveBatch(){
  const materialId = document.getElementById("bf_material").value;
  const expiryDate = document.getElementById("bf_exp").value;
  if(!materialId || !expiryDate){ toast("أكمل الحقول المطلوبة","error"); return; }
  state.batches.unshift({
    id:uid(), materialId,
    batchNo: document.getElementById("bf_no").value.trim(),
    supplier: document.getElementById("bf_supplier").value.trim(),
    prodDate: document.getElementById("bf_prod").value,
    expiryDate,
    qty: num(document.getElementById("bf_qty").value)
  });
  saveState();
  closeModal();
  renderBatches();
  toast("تم حفظ الدفعة");
}
function deleteBatch(id){
  state.batches = state.batches.filter(b=>b.id!==id);
  saveState();
  renderBatches();
}

/* ============================================================
   12) التنبيهات (Alerts)
   ============================================================ */
function computeAlerts(){
  const alerts = [];
  state.materials.forEach(m=>{
    if(m.stock<=0) alerts.push({type:"danger", text:`المادة "${m.name}" نفدت من المخزون`});
    else if(m.stock<=num(m.minAlert)) alerts.push({type:"warn", text:`المادة "${m.name}" منخفضة (${m.stock} ${m.unit})`});
  });
  state.batches.forEach(b=>{
    const m = findMaterial(b.materialId);
    const st = batchStatus(b);
    if(st.cls==="danger") alerts.push({type:"danger", text:`دفعة "${m?m.name:''}" رقم ${b.batchNo} منتهية الصلاحية`});
    else if(st.cls==="warn") alerts.push({type:"warn", text:`دفعة "${m?m.name:''}" رقم ${b.batchNo}: ${st.label}`});
  });
  // هدر مرتفع خلال آخر 7 أيام (أعلى من 15% من متوسط قيمة المخزون كتحذير بسيط)
  const weekAgo = new Date(Date.now()-7*86400000).toISOString().slice(0,10);
  const recentWasteValue = state.waste.filter(w=>w.date>=weekAgo).reduce((s,w)=>s+w.cost,0);
  const invValue = state.materials.reduce((s,m)=>s+m.stock*m.avgCost,0);
  if(invValue>0 && recentWasteValue > invValue*0.15){
    alerts.push({type:"warn", text:`الهدر خلال آخر 7 أيام مرتفع نسبيًا: ${money(recentWasteValue)}`});
  }
  return alerts;
}

/* ============================================================
   13) لوحة التحكم (Dashboard) + الرسوم البيانية
   ============================================================ */
let chartWasteObj, chartProfitObj, chartProductsObj;

function renderDashboard(){
  // التنبيهات
  const alerts = computeAlerts();
  const box = document.getElementById("alertsBox");
  box.innerHTML = alerts.length
    ? alerts.slice(0,8).map(a=>`<div class="alert-item ${a.type}">⚠️ ${a.text}</div>`).join("")
    : `<div class="alert-item" style="background:rgba(47,168,107,.12);color:var(--ok)">✅ لا توجد تنبيهات حاليًا</div>`;

  const invValue = state.materials.reduce((s,m)=>s+m.stock*m.avgCost,0);
  const totalWaste = state.waste.reduce((s,w)=>s+w.cost,0);
  const today = todayStr();
  const weekAgo = new Date(Date.now()-7*86400000).toISOString().slice(0,10);
  const monthAgo = new Date(Date.now()-30*86400000).toISOString().slice(0,10);
  const profitSum = (from)=>state.sales.filter(s=>s.date>=from).reduce((s,x)=>s+x.profit,0);

  const cards = [
    ["قيمة المخزون الحالية", money(invValue)],
    ["إجمالي قيمة الهدر", money(totalWaste)],
    ["أرباح اليوم", money(profitSum(today))],
    ["أرباح آخر 7 أيام", money(profitSum(weekAgo))],
    ["أرباح آخر 30 يوم", money(profitSum(monthAgo))],
    ["عدد المواد الخام", state.materials.length],
  ];
  document.getElementById("dashCards").innerHTML = cards.map(([label,value])=>`
    <div class="card stat-card"><div class="label">${label}</div><div class="value">${value}</div></div>
  `).join("");

  drawWasteChart();
  drawProfitChart();
  drawProductsChart();
}

function drawWasteChart(){
  const byMaterial = {};
  state.waste.forEach(w=>{
    const m = findMaterial(w.materialId);
    const name = m?m.name:"محذوفة";
    byMaterial[name] = (byMaterial[name]||0) + w.cost;
  });
  const sorted = Object.entries(byMaterial).sort((a,b)=>b[1]-a[1]).slice(0,7);
  const ctx = document.getElementById("chartWaste");
  if(chartWasteObj) chartWasteObj.destroy();
  chartWasteObj = new Chart(ctx, {
    type:"bar",
    data:{ labels: sorted.map(s=>s[0]), datasets:[{label:"قيمة الهدر", data: sorted.map(s=>s[1]), backgroundColor:"#e0483e"}] },
    options:{ responsive:true, plugins:{legend:{display:false}} }
  });
}
function drawProfitChart(){
  const days = [];
  for(let i=13;i>=0;i--) days.push(new Date(Date.now()-i*86400000).toISOString().slice(0,10));
  const values = days.map(d=> state.sales.filter(s=>s.date===d).reduce((s,x)=>s+x.profit,0));
  const ctx = document.getElementById("chartProfit");
  if(chartProfitObj) chartProfitObj.destroy();
  chartProfitObj = new Chart(ctx, {
    type:"line",
    data:{ labels: days, datasets:[{label:"الربح اليومي", data: values, borderColor:"#2f6fed", backgroundColor:"rgba(47,111,237,.15)", fill:true, tension:.3}] },
    options:{ responsive:true, plugins:{legend:{display:false}} }
  });
}
function drawProductsChart(){
  const rows = state.recipes.map(r=>({name:r.name, profit:num(r.sellPrice)-recipeCost(r)})).sort((a,b)=>b.profit-a.profit);
  const top = rows.slice(0,4), bottom = rows.slice(-3).reverse();
  const combined = [...top, ...bottom.filter(b=>!top.includes(b))];
  const ctx = document.getElementById("chartProducts");
  if(chartProductsObj) chartProductsObj.destroy();
  chartProductsObj = new Chart(ctx, {
    type:"bar",
    data:{ labels: combined.map(c=>c.name), datasets:[{label:"الربح لكل وحدة", data: combined.map(c=>c.profit),
      backgroundColor: combined.map(c=>c.profit>=0?"#2fa86b":"#e0483e")}] },
    options:{ responsive:true, indexAxis:"y", plugins:{legend:{display:false}} }
  });
}

/* ============================================================
   14) التقارير (Reports)
   ============================================================ */
function renderReportsFilters(){
  const matSel = document.getElementById("repMaterial");
  const prodSel = document.getElementById("repProduct");
  if(matSel.options.length<=1) matSel.innerHTML = '<option value="">كل المواد</option>' + materialOptions();
  if(prodSel.options.length<=1) prodSel.innerHTML = '<option value="">كل المنتجات</option>' + state.recipes.map(r=>`<option value="${r.id}">${r.name}</option>`).join("");
}

let lastReportData = null;

function buildReport(){
  const from = document.getElementById("repFrom").value || "0000-01-01";
  const to = document.getElementById("repTo").value || "9999-12-31";
  const matF = document.getElementById("repMaterial").value;
  const prodF = document.getElementById("repProduct").value;

  const waste = state.waste.filter(w=>w.date>=from && w.date<=to && (!matF||w.materialId===matF));
  const sales = state.sales.filter(s=>s.date>=from && s.date<=to && (!prodF||s.recipeId===prodF));

  const wasteTotal = waste.reduce((s,w)=>s+w.cost,0);
  const revenueTotal = sales.reduce((s,x)=>s+x.revenue,0);
  const costTotal = sales.reduce((s,x)=>s+x.cost,0);
  const profitTotal = revenueTotal-costTotal;
  const invValue = state.materials.reduce((s,m)=>s+m.stock*m.avgCost,0);

  lastReportData = {from,to,waste,sales,wasteTotal,revenueTotal,costTotal,profitTotal,invValue};

  document.getElementById("reportOutput").innerHTML = `
    <h3>ملخص الفترة من ${from==="0000-01-01"?"البداية":from} إلى ${to==="9999-12-31"?"اليوم":to}</h3>
    <div class="cards-grid">
      <div class="card stat-card"><div class="label">إجمالي الإيرادات</div><div class="value">${money(revenueTotal)}</div></div>
      <div class="card stat-card"><div class="label">إجمالي تكلفة البضاعة المباعة</div><div class="value">${money(costTotal)}</div></div>
      <div class="card stat-card"><div class="label">صافي الربح</div><div class="value">${money(profitTotal)}</div></div>
      <div class="card stat-card"><div class="label">إجمالي قيمة الهدر</div><div class="value">${money(wasteTotal)}</div></div>
      <div class="card stat-card"><div class="label">قيمة المخزون الحالية</div><div class="value">${money(invValue)}</div></div>
    </div>
    <h3>تفاصيل الهدر (${waste.length} عملية)</h3>
    <div class="table-wrap"><table><thead><tr><th>المادة</th><th>الكمية</th><th>السبب</th><th>التاريخ</th><th>القيمة</th></tr></thead>
      <tbody>${waste.map(w=>{const m=findMaterial(w.materialId);return `<tr><td>${m?m.name:"-"}</td><td>${w.qty}</td><td>${w.reason}</td><td>${w.date}</td><td>${money(w.cost)}</td></tr>`}).join("")}</tbody>
    </table></div>
    <h3>تفاصيل المبيعات (${sales.length} عملية)</h3>
    <div class="table-wrap"><table><thead><tr><th>المنتج</th><th>الكمية</th><th>الإيراد</th><th>الربح</th><th>التاريخ</th></tr></thead>
      <tbody>${sales.map(s=>{const r=findRecipe(s.recipeId);return `<tr><td>${r?r.name:"-"}</td><td>${s.qty}</td><td>${money(s.revenue)}</td><td>${money(s.profit)}</td><td>${s.date}</td></tr>`}).join("")}</tbody>
    </table></div>
  `;
}

/* ============================================================
   15) التصدير: Excel / PDF / طباعة
   ============================================================ */
function exportTableExcel(tableId, filename){
  const tbl = document.getElementById(tableId);
  const wb = XLSX.utils.table_to_book(tbl, {sheet:"Sheet1"});
  XLSX.writeFile(wb, filename+".xlsx");
  toast("تم تصدير ملف Excel");
}

function pdfHeader(doc, title){
  const name = state.settings.restaurantName||"المطعم";
  let y = 40;
  if(state.settings.logo){
    try{ doc.addImage(state.settings.logo, "PNG", 40, 20, 40, 40); }catch(e){}
  }
  doc.setFontSize(16);
  doc.text(name, 300, 35, {align:"center"});
  doc.setFontSize(12);
  doc.text(title, 300, 55, {align:"center"});
  doc.setFontSize(9);
  doc.text(`تاريخ التقرير: ${nowDateTimeStr()}   |   بواسطة: ${state.settings.currentUser||"-"}`, 300, 72, {align:"center"});
  return 90;
}
function pdfFooter(doc){
  const pageCount = doc.internal.getNumberOfPages();
  for(let i=1;i<=pageCount;i++){
    doc.setPage(i);
    doc.setFontSize(9);
    doc.text(`صفحة ${i} من ${pageCount}`, 300, doc.internal.pageSize.height-20, {align:"center"});
  }
}
function genericExportPDF(title, head, body, totalsRow, filename){
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({orientation:"landscape"});
  const startY = pdfHeader(doc, title);
  doc.autoTable({
    head:[head], body, startY,
    foot: totalsRow?[totalsRow]:undefined,
    styles:{font:"helvetica", halign:"center"},
    headStyles:{fillColor:[47,111,237]},
    footStyles:{fillColor:[240,240,240], textColor:20}
  });
  pdfFooter(doc);
  doc.save(filename+".pdf");
  toast("تم تصدير ملف PDF");
}

function exportMaterialsPDF(){
  const head = ["المادة","المورد","الوحدة","الكمية","متوسط التكلفة","آخر سعر","الحد الأدنى"];
  const body = state.materials.map(m=>[m.name,m.supplier||"-",m.unit,m.stock,m.avgCost.toFixed(2),m.lastPrice,m.minAlert]);
  genericExportPDF("تقرير المواد الخام", head, body, null, "المواد_الخام");
}
function exportWastePDF(){
  const head = ["المادة","الكمية","السبب","الموظف","التاريخ","القيمة"];
  let total = 0;
  const body = state.waste.map(w=>{
    const m=findMaterial(w.materialId); total+=w.cost;
    return [m?m.name:"-", w.qty, w.reason, w.employee, w.date, w.cost.toFixed(2)];
  });
  genericExportPDF("تقرير الهدر", head, body, ["","","","","الإجمالي", total.toFixed(2)], "تقرير_الهدر");
}
function exportReportExcel(){
  if(!lastReportData){ toast("أنشئ التقرير أولًا","error"); return; }
  const d = lastReportData;
  const wasteRows = d.waste.map(w=>{const m=findMaterial(w.materialId);return {المادة:m?m.name:"-", الكمية:w.qty, السبب:w.reason, التاريخ:w.date, القيمة:w.cost};});
  const salesRows = d.sales.map(s=>{const r=findRecipe(s.recipeId);return {المنتج:r?r.name:"-", الكمية:s.qty, الإيراد:s.revenue, الربح:s.profit, التاريخ:s.date};});
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(wasteRows), "الهدر");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(salesRows), "المبيعات");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{
    "من":d.from,"إلى":d.to,"الإيرادات":d.revenueTotal,"التكلفة":d.costTotal,"الربح":d.profitTotal,"الهدر":d.wasteTotal,"قيمة_المخزون":d.invValue
  }]), "الملخص");
  XLSX.writeFile(wb, "التقرير.xlsx");
  toast("تم تصدير التقرير Excel");
}
function exportReportPDF(){
  if(!lastReportData){ toast("أنشئ التقرير أولًا","error"); return; }
  const d = lastReportData;
  const head = ["البند","القيمة"];
  const body = [
    ["إجمالي الإيرادات", d.revenueTotal.toFixed(2)],
    ["إجمالي التكلفة", d.costTotal.toFixed(2)],
    ["صافي الربح", d.profitTotal.toFixed(2)],
    ["إجمالي الهدر", d.wasteTotal.toFixed(2)],
    ["قيمة المخزون الحالية", d.invValue.toFixed(2)],
  ];
  genericExportPDF(`تقرير الفترة ${d.from} - ${d.to}`, head, body, null, "التقرير_الشامل");
}

/* ============================================================
   16) الإعدادات (Settings) + النسخ الاحتياطي
   ============================================================ */
function loadSettingsForm(){
  document.getElementById("setRestName").value = state.settings.restaurantName||"";
  document.getElementById("setUser").value = state.settings.currentUser||"";
  document.getElementById("setExpiryDays").value = state.settings.expiryAlertDays||7;
  document.getElementById("brandName").textContent = state.settings.restaurantName||"نظام إدارة المطعم";
  if(state.settings.logo){
    document.getElementById("brandLogo").src = state.settings.logo;
    document.getElementById("brandLogo").classList.remove("hidden");
  }
}
function saveSettings(){
  state.settings.restaurantName = document.getElementById("setRestName").value.trim() || "مطعمي";
  state.settings.currentUser = document.getElementById("setUser").value.trim() || "المستخدم";
  state.settings.expiryAlertDays = num(document.getElementById("setExpiryDays").value) || 7;
  const file = document.getElementById("setLogo").files[0];
  if(file){
    const reader = new FileReader();
    reader.onload = ()=>{
      state.settings.logo = reader.result;
      saveState(); loadSettingsForm();
      toast("تم حفظ الإعدادات");
    };
    reader.readAsDataURL(file);
  }else{
    saveState();
    loadSettingsForm();
    toast("تم حفظ الإعدادات");
  }
}
function resetAllData(){
  if(!confirm("سيتم حذف جميع البيانات نهائيًا من هذا المتصفح. هل أنت متأكد؟")) return;
  if(!confirm("تأكيد أخير: لا يمكن التراجع عن هذه الخطوة. متابعة؟")) return;
  state = defaultState();
  saveState();
  location.reload();
}
function exportBackup(){
  const blob = new Blob([JSON.stringify(state,null,2)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `backup_${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast("تم تنزيل النسخة الاحتياطية");
}
document.getElementById("importBackup").addEventListener("change", (e)=>{
  const file = e.target.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = ()=>{
    try{
      const data = JSON.parse(reader.result);
      if(!confirm("سيتم استبدال جميع البيانات الحالية بالنسخة المستوردة. متابعة؟")) return;
      state = Object.assign(defaultState(), data);
      saveState();
      location.reload();
    }catch(err){
      toast("ملف غير صالح","error");
    }
  };
  reader.readAsText(file);
});

/* ============================================================
   17) بدء التشغيل (Init)
   ============================================================ */
function init(){
  applyDarkMode();
  loadSettingsForm();
  goToPage("dashboard");
}
document.addEventListener("DOMContentLoaded", init);
