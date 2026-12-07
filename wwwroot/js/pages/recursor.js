// ========================= LOCALIZATION =========================
let M = {};
(function(){ try { const el = document.getElementById('i18n-recursor'); if (el?.textContent) M = JSON.parse(el.textContent); } catch {} })();

// ========================= ANTIFORGERY =========================
function getCsrf() {
    const el = document.querySelector('input[name="__RequestVerificationToken"]');
    return el ? el.value : '';
}

// ========================= ADD FORWARD ZONE =========================
async function addForwardZone() {
    const selectedZone = document.getElementById("availableZones")?.value;
    if (!selectedZone) {
        showToast('warning', M.Toast_SelectZone);
        return;
    }

    try {
        const response = await fetch(window.location.pathname + "?handler=AddForwardZone", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "RequestVerificationToken": getCsrf()
            },
            body: JSON.stringify({ Zone: selectedZone })
        });

        const result = await response.json();
        if (!response.ok || !result.success) {
            showToast('danger', result.message || M.Toast_AddFail);
            return;
        }

        showToast('success', result.message || M.Toast_Added);
        setTimeout(() => location.reload(), 600);
    } catch (error) {
        console.error(error);
        showToast('danger', M.Toast_AddFail);
    }
}

// ========================= DELETE FLOW =========================
let deleteTarget = null;
const confirmModal = document.getElementById("confirmModal");
const confirmation = bootstrap.Modal.getOrCreateInstance(confirmModal);

function removeForwardZone(name, id, trigger) {
    deleteTarget = { name, id };
    const msgTmpl = M.Confirm_DeleteMsg;
    document.getElementById("confirmMessage").textContent = msgTmpl.replace('{name}', name);
    if (trigger) confirmModal.addEventListener("hidden.bs.modal", () => trigger.focus(), { once: true });
    confirmation.show(trigger);
}

confirmModal.addEventListener("hidden.bs.modal", () => {
    deleteTarget = null;
});

document.getElementById("confirmYes").addEventListener("click", async () => {
    if (!deleteTarget) return;
    confirmation.hide();
    const { name, id } = deleteTarget;
    deleteTarget = null;

    try {
        const response = await fetch(window.location.pathname + "?handler=RemoveForwardZone", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "RequestVerificationToken": getCsrf()
            },
            body: JSON.stringify({ Id: id, Zone: name })
        });

        const result = await response.json();
        if (!response.ok || !result.success) {
            showToast('danger', result.message || M.Toast_RemoveFail);
            return;
        }

        showToast('success', result.message || M.Toast_Removed);
        setTimeout(() => location.reload(), 600);
    } catch (error) {
        console.error(error);
        showToast('danger', M.Toast_RemoveFail);
    }
});

// ========================= EDIT ZONE =========================
function editZone(name, forwardTo, id) {
    const dnsContainer = document.getElementById("editZoneDNSContainer");
    dnsContainer.innerHTML = "";

    const dnsList = Array.isArray(forwardTo)
        ? forwardTo.map(x => String(x).trim()).filter(Boolean)
        : [];

    if (dnsList.length === 0) dnsList.push("");

    dnsList.forEach((dns, idx) => addDnsField(dns, idx > 0));
    const modal = document.getElementById("editZoneModal");
    document.getElementById("zone_name-modal").textContent = name;
    modal.dataset.zoneId = id || "";

    const transportContainer = document.getElementById("rootTransportContainer");
    const transportSelect = document.getElementById("rootTransport");
    const isRoot = name === ".";
    transportContainer.hidden = !isRoot;
    transportSelect.value = isRoot && dnsList.length > 0 && dnsList.every(x => /:853$/.test(x))
        ? "dot"
        : "direct";

    bootstrap.Modal.getOrCreateInstance(modal).show();
}

function replaceServerPort(value, port) {
    const v = String(value || "").trim();
    if (!v) return v;
    return /:\d+$/.test(v) ? v.replace(/:\d+$/, `:${port}`) : `${v}:${port}`;
}

function applyRootTransportPort() {
    if (document.getElementById("zone_name-modal").textContent !== ".") return;
    const port = document.getElementById("rootTransport").value === "dot" ? 853 : 53;
    document.querySelectorAll("#editZoneDNSContainer input").forEach(input => {
        input.value = replaceServerPort(input.value, port);
    });
}

// ========================= ADD DNS FIELD ROW =========================
function addDnsField(value = "", showRemoveButton = true) {
    const dnsContainer = document.getElementById("editZoneDNSContainer");

    const row = document.createElement("div");
    row.className = "input-group mb-2";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "form-control";
    input.placeholder = M.Placeholder_IpPort;
    input.value = value;

    row.appendChild(input);

    if (showRemoveButton) {
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "btn btn-danger";
        removeButton.innerHTML = '<i class="fa fa-trash"></i>';
        removeButton.addEventListener("click", () => {
            dnsContainer.removeChild(row);
            updateRemoveButtons();
        });
        row.appendChild(removeButton);
    }

    dnsContainer.appendChild(row);
    updateRemoveButtons();
}

// ========================= TOGGLE REMOVE BUTTONS =========================
function updateRemoveButtons() {
    const rows = document.querySelectorAll("#editZoneDNSContainer .input-group");
    const removeButtons = document.querySelectorAll("#editZoneDNSContainer .btn-danger");
    if (rows.length <= 1) removeButtons.forEach(b => b.style.display = "none");
    else removeButtons.forEach(b => b.style.display = "inline-block");
}

// ========================= SAVE CHANGES =========================
async function saveRecord() {
    const inputs = document.querySelectorAll("#editZoneDNSContainer input");
    const dnsServers = Array.from(inputs)
        .map(i => i.value.trim())
        .filter(Boolean);

    const modalElement = document.getElementById("editZoneModal");
    const name = document.getElementById("zone_name-modal").textContent;
    const id = modalElement.dataset.zoneId || "";
    const transport = name === "." ? document.getElementById("rootTransport").value : "";

    if (dnsServers.length === 0) {
        showToast('warning', M.Toast_NoDns);
        return;
    }

    for (let i = 0; i < dnsServers.length; i++) {
        const err = validateIPv4withPort(dnsServers[i]);
        if (err) {
            const tmpl = M.Toast_DnsIdx;
            showToast('warning', tmpl.replace('{n}', (i + 1)).replace('{err}', err));
            return;
        }
    }

    try {
        const response = await fetch(window.location.pathname + "?handler=editZone", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "RequestVerificationToken": getCsrf()
            },
            body: JSON.stringify({ Id: id, Name: name, DnsServers: dnsServers.join(","), Transport: transport })
        });

        const result = await response.json();
        if (!response.ok || !result.success) {
            showToast('danger', result.message || M.Toast_SaveFail);
            return;
        }

        showToast('success', result.message || M.Toast_SaveOk);
        const modal = bootstrap.Modal.getInstance(modalElement);
        modal?.hide();
        setTimeout(() => location.reload(), 600);

    } catch (error) {
        console.error(error);
        showToast('danger', M.Toast_SaveFail);
    }
}

document.querySelectorAll(".js-edit-zone").forEach(button => {
    button.addEventListener("click", () => {
        let forwardTo = [];
        try { forwardTo = JSON.parse(button.dataset.forwardTo || "[]"); } catch { }
        editZone(button.dataset.zoneName || "", forwardTo, button.dataset.zoneId || "");
    });
});

document.getElementById("rootTransport").addEventListener("change", applyRootTransportPort);

document.querySelectorAll(".js-remove-zone").forEach(button => {
    button.addEventListener("click", () => {
        removeForwardZone(button.dataset.zoneName || "", button.dataset.zoneId || "", button);
    });
});
