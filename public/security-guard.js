(function () {
    'use strict';

    const path = window.location.pathname.toLowerCase();
    const isAdminPage = path.endsWith('/admin.html');
    const isDoctorPage = path.endsWith('/doctor.html');
    const isReceptionPage = path.endsWith('/reception.html');

    if (!isAdminPage && !isDoctorPage && !isReceptionPage) return;

    const PAGE_TYPE = isAdminPage ? 'admin' : (isDoctorPage ? 'doctor' : 'reception');
    let pendingResetCount = 0;

    function getClinicSlug() {
        const q = new URLSearchParams(window.location.search).get('clinic');
        if (q) return q;
        if (isDoctorPage) return localStorage.getItem('saved_doc_clinic_slug') || 'default-clinic';
        if (isReceptionPage) return localStorage.getItem('saved_rec_clinic_slug') || 'default-clinic';
        return '';
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function generateReadablePassword(len = 8) {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
        const arr = new Uint32Array(len);
        window.crypto.getRandomValues(arr);
        let out = '';
        for (let i = 0; i < len; i++) {
            out += chars[arr[i] % chars.length];
        }
        return out;
    }

    function injectSecurityStyles() {
        if (document.getElementById('cf-sec-styles')) return;
        const style = document.createElement('style');
        style.id = 'cf-sec-styles';
        style.textContent = `
            #cf-settings-security-card {
                background: var(--card, #ffffff);
                color: var(--text, #1e293b);
                border: 1px solid var(--border, #e2e8f0);
                border-radius: 20px;
                padding: 22px;
                margin-top: 20px;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.05);
                font-family: 'Tajawal', Arial, sans-serif;
                text-align: start;
            }
            #cf-settings-security-card h3 {
                margin: 0 0 14px;
                color: var(--accent, #10b981);
                font-size: 1.15rem;
                border-bottom: 2px dashed var(--border, #e2e8f0);
                padding-bottom: 10px;
            }
            .cf-sec-card-actions {
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
            }
            .cf-sec-action-btn {
                flex: 1;
                min-width: 180px;
                padding: 13px 16px;
                border: none;
                border-radius: 12px;
                font-family: inherit;
                font-size: 0.96rem;
                font-weight: 800;
                cursor: pointer;
                color: #ffffff;
                transition: 0.2s;
            }
            .cf-sec-action-btn:hover { filter: brightness(1.08); transform: translateY(-1px); }
            .cf-sec-action-btn.pass { background: #10b981; }
            .cf-sec-action-btn.reset { background: #3b82f6; }
            .cf-sec-action-btn.lock { background: #ef4444; }
            #cf-header-settings-btn {
                background: var(--bg, #f4f7f6);
                border: 1px solid var(--border, #e2e8f0);
                color: var(--text, #1e293b);
                padding: 9px 15px;
                border-radius: 12px;
                cursor: pointer;
                font-weight: 800;
                font-family: inherit;
                font-size: 0.92rem;
                transition: 0.2s;
                display: inline-flex;
                align-items: center;
                gap: 7px;
            }
            #cf-header-settings-btn:hover {
                border-color: var(--accent, #10b981);
                color: var(--accent, #10b981);
            }
            .cf-badge-count {
                background: #ef4444;
                color: #ffffff;
                border-radius: 999px;
                padding: 2px 8px;
                font-size: 0.78rem;
                font-weight: 900;
            }
            .cf-req-card {
                background: #0f172a;
                border: 1px solid #334155;
                border-radius: 14px;
                padding: 14px;
                margin-bottom: 12px;
                text-align: right;
            }
            .cf-req-head {
                display: flex;
                justify-content: space-between;
                align-items: center;
                flex-wrap: wrap;
                gap: 6px;
                margin-bottom: 8px;
            }
            .cf-req-tag {
                font-size: 0.78rem;
                font-weight: 800;
                padding: 3px 9px;
                border-radius: 999px;
                background: #1e293b;
                color: #38bdf8;
                border: 1px solid #334155;
            }
            .cf-req-tag.warn { color: #fbbf24; }
            @media print {
                #cf-sec-overlay,
                #cf-pass-modal,
                #cf-settings-hub,
                #cf-settings-security-card,
                #cf-header-settings-btn,
                #cf-nav-settings-item {
                    display: none !important;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function removeExistingOverlay() {
        const old = document.getElementById('cf-sec-overlay');
        if (old) old.remove();
    }

    async function doLogout() {
        try {
            await originalFetch('/api/auth/logout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ page: PAGE_TYPE })
            });
        } catch (e) {}
        window.location.reload();
    }

    // شاشة تسجيل الدخول + طلب التفعيل الأولي + "نسيت كلمة المرور"
    function showAuthOverlay({ needsSetup, reasonMsg }) {
        injectSecurityStyles();
        removeExistingOverlay();

        const labels = {
            admin: {
                loginTitle: '🔐 تسجيل دخول الأدمن',
                loginSub: 'أدخل كلمة مرور الأدمن الخاصة بلوحة الإدارة فقط'
            },
            doctor: {
                loginTitle: '🩺 تسجيل دخول الطبيب',
                loginSub: 'أدخل كلمة مرور الطبيب الخاصة بهذه الصفحة فقط',
                setupTitle: '🔒 الحساب بانتظار التفعيل من الإدارة',
                setupSub: 'لحماية ملفات مرضاك، يتم تعيين كلمة المرور الأولى من طرف الأدمن فقط. أرسل طلب تفعيل لاستلام كلمة المرور.'
            },
            reception: {
                loginTitle: '🖥️ تسجيل دخول مكتب الاستقبال',
                loginSub: 'أدخل كلمة مرور الاستقبال الخاصة بهذه العيادة فقط',
                setupTitle: '🔒 الاستقبال بانتظار التفعيل من الإدارة',
                setupSub: 'لحماية بيانات العيادة، يتم تعيين كلمة المرور الأولى لمكتب الاستقبال عبر الأدمن فقط.'
            }
        }[PAGE_TYPE];

        let mode = needsSetup && !isAdminPage ? 'setup_request' : 'login';

        const overlay = document.createElement('div');
        overlay.id = 'cf-sec-overlay';
        overlay.setAttribute('dir', 'rtl');
        overlay.style.cssText =
            'position:fixed;inset:0;z-index:999999;background:rgba(15,23,42,0.95);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Tajawal,Arial,sans-serif;';

        function renderCard() {
            if (mode === 'login') {
                const forgotBtnHtml = !isAdminPage
                    ? `<button id="cf-sec-forgot-btn" type="button"
                        style="margin-top:12px;background:transparent;border:none;color:#38bdf8;font-size:0.9rem;font-weight:800;cursor:pointer;text-decoration:underline;font-family:inherit;">
                        ❓ نسيت كلمة المرور؟ طلب استعادة من الأدمن
                       </button>`
                    : '';

                overlay.innerHTML = `
                    <div style="background:#1e293b;color:#f8fafc;border:2px solid #10b981;border-radius:22px;padding:30px 24px;width:100%;max-width:420px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
                        <div style="font-size:2.6rem;margin-bottom:8px;">🛡️</div>
                        <h2 style="margin:0 0 8px;color:#10b981;font-size:1.35rem;">${labels.loginTitle}</h2>
                        <p style="margin:0 0 18px;color:#94a3b8;font-size:0.9rem;font-weight:700;">${labels.loginSub}</p>
                        <input id="cf-sec-pass" type="password" autocomplete="current-password" placeholder="أدخل كلمة المرور هنا..."
                            style="width:100%;box-sizing:border-box;padding:14px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:1.05rem;text-align:center;margin-bottom:12px;outline:none;font-family:inherit;">
                        <div id="cf-sec-err" style="color:#f87171;font-size:0.88rem;font-weight:800;min-height:22px;margin-bottom:10px;">${escapeHtml(reasonMsg || '')}</div>
                        <button id="cf-sec-submit" type="button"
                            style="width:100%;padding:14px;border:none;border-radius:12px;background:#10b981;color:#fff;font-size:1.05rem;font-weight:800;cursor:pointer;font-family:inherit;">
                            دخول آمن
                        </button>
                        ${forgotBtnHtml}
                    </div>
                `;

                const passInput = document.getElementById('cf-sec-pass');
                const submitBtn = document.getElementById('cf-sec-submit');
                const errBox = document.getElementById('cf-sec-err');

                async function handleLogin() {
                    const password = passInput.value;
                    if (!password) {
                        errBox.textContent = 'يرجى إدخال كلمة المرور.';
                        return;
                    }
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'جاري التحقق...';
                    errBox.textContent = '';

                    try {
                        let endpoint = '/api/admin/login';
                        let payload = { password };
                        if (isDoctorPage) {
                            endpoint = '/api/auth/doctor-login';
                            payload = { clinic_slug: getClinicSlug(), password };
                        } else if (isReceptionPage) {
                            endpoint = '/api/auth/reception-login';
                            payload = { clinic_slug: getClinicSlug(), password };
                        }

                        const res = await originalFetch(endpoint, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'same-origin',
                            body: JSON.stringify(payload)
                        });
                        const data = await res.json().catch(() => ({}));
                        if (res.ok) {
                            window.location.reload();
                        } else {
                            errBox.textContent = data.error || 'كلمة المرور غير صحيحة.';
                            submitBtn.disabled = false;
                            submitBtn.textContent = 'دخول آمن';
                            passInput.select();
                        }
                    } catch (e) {
                        errBox.textContent = 'تعذر الاتصال بالخادم.';
                        submitBtn.disabled = false;
                        submitBtn.textContent = 'دخول آمن';
                    }
                }

                submitBtn.addEventListener('click', handleLogin);
                passInput.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') handleLogin();
                });

                const forgotBtn = document.getElementById('cf-sec-forgot-btn');
                if (forgotBtn) {
                    forgotBtn.addEventListener('click', () => {
                        reasonMsg = '';
                        mode = 'forgot_request';
                        renderCard();
                    });
                }
                setTimeout(() => passInput.focus(), 60);
                return;
            }

            // واجهة طلب التفعيل الأولي أو استعادة كلمة المرور عبر الأدمن
            const isInitial = mode === 'setup_request';
            const cardTitle = isInitial ? labels.setupTitle : '🔑 استعادة كلمة المرور عبر الأدمن';
            const cardSub = isInitial
                ? labels.setupSub
                : 'سيتم إرسال طلب فوري إلى لوحة الأدمن لتعيين كلمة مرور جديدة وتزويدك بها.';

            overlay.innerHTML = `
                <div style="background:#1e293b;color:#f8fafc;border:2px solid #f59e0b;border-radius:22px;padding:28px 24px;width:100%;max-width:430px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
                    <div style="font-size:2.5rem;margin-bottom:8px;">${isInitial ? '🔐' : '📩'}</div>
                    <h2 style="margin:0 0 8px;color:#fbbf24;font-size:1.3rem;">${cardTitle}</h2>
                    <p style="margin:0 0 16px;color:#94a3b8;font-size:0.9rem;font-weight:700;line-height:1.6;">${cardSub}</p>
                    <input id="cf-req-note" type="text" maxlength="160" placeholder="اسمك أو رقم هاتفك للتأكيد (اختياري)..."
                        style="width:100%;box-sizing:border-box;padding:13px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:0.98rem;text-align:center;margin-bottom:12px;outline:none;font-family:inherit;">
                    <div id="cf-req-msg" style="font-size:0.9rem;font-weight:800;min-height:24px;margin-bottom:12px;line-height:1.5;"></div>
                    <button id="cf-req-send" type="button"
                        style="width:100%;padding:14px;border:none;border-radius:12px;background:#f59e0b;color:#0f172a;font-size:1.02rem;font-weight:900;cursor:pointer;font-family:inherit;">
                        ${isInitial ? '📩 إرسال طلب تفعيل للأدمن' : '📩 إرسال طلب استعادة للأدمن'}
                    </button>
                    <button id="cf-req-back" type="button"
                        style="margin-top:12px;width:100%;padding:11px;border:1px solid #334155;border-radius:12px;background:#0f172a;color:#cbd5e1;font-size:0.92rem;font-weight:800;cursor:pointer;font-family:inherit;">
                        ${isInitial ? 'لدي كلمة المرور بالفعل — تسجيل الدخول' : '⬅️ رجوع لتسجيل الدخول'}
                    </button>
                </div>
            `;

            const noteInput = document.getElementById('cf-req-note');
            const sendBtn = document.getElementById('cf-req-send');
            const msgBox = document.getElementById('cf-req-msg');

            sendBtn.addEventListener('click', async () => {
                sendBtn.disabled = true;
                sendBtn.textContent = 'جاري إرسال الطلب...';
                msgBox.textContent = '';
                try {
                    const res = await originalFetch('/api/auth/request-reset', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'same-origin',
                        body: JSON.stringify({
                            page: PAGE_TYPE,
                            clinic_slug: getClinicSlug(),
                            note: noteInput.value.trim(),
                            request_kind: isInitial ? 'initial_setup' : 'forgot'
                        })
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok) {
                        msgBox.style.color = '#34d399';
                        msgBox.textContent = '✔️ ' + (data.message || 'تم إرسال الطلب للأدمن بنجاح.');
                        sendBtn.textContent = '✔️ تم إرسال الطلب';
                    } else {
                        msgBox.style.color = '#f87171';
                        msgBox.textContent = data.error || 'تعذر إرسال الطلب.';
                        sendBtn.disabled = false;
                        sendBtn.textContent = isInitial ? '📩 إرسال طلب تفعيل للأدمن' : '📩 إرسال طلب استعادة للأدمن';
                    }
                } catch {
                    msgBox.style.color = '#f87171';
                    msgBox.textContent = 'تعذر الاتصال بالخادم.';
                    sendBtn.disabled = false;
                    sendBtn.textContent = isInitial ? '📩 إرسال طلب تفعيل للأدمن' : '📩 إرسال طلب استعادة للأدمن';
                }
            });

            document.getElementById('cf-req-back').addEventListener('click', () => {
                mode = 'login';
                renderCard();
            });
        }

        document.body.appendChild(overlay);
        renderCard();
    }

    async function refreshAdminPendingCount() {
        if (!isAdminPage) return;
        try {
            const res = await originalFetch('/api/admin/reset-requests', { credentials: 'same-origin' });
            if (!res.ok) return;
            const data = await res.json();
            pendingResetCount = parseInt(data.pending_count || 0, 10);

            const headerBtn = document.getElementById('cf-header-settings-btn');
            if (headerBtn) {
                headerBtn.innerHTML = pendingResetCount > 0
                    ? `⚙️ الإعدادات <span class="cf-badge-count">${pendingResetCount}</span>`
                    : '⚙️ الإعدادات';
            }
        } catch {}
    }

    function openSettingsHubModal() {
        const oldHub = document.getElementById('cf-settings-hub');
        if (oldHub) oldHub.remove();

        const hub = document.createElement('div');
        hub.id = 'cf-settings-hub';
        hub.setAttribute('dir', 'rtl');
        hub.style.cssText =
            'position:fixed;inset:0;z-index:999997;background:rgba(15,23,42,0.78);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Tajawal,Arial,sans-serif;';

        const badgeHtml = pendingResetCount > 0
            ? ` <span class="cf-badge-count" style="margin-right:6px;">${pendingResetCount}</span>`
            : '';

        const adminBtnsHtml = isAdminPage
            ? `<button id="cf-hub-requests" style="width:100%;padding:13px;margin-bottom:10px;border:none;border-radius:12px;background:#f59e0b;color:#0f172a;font-size:1rem;font-weight:900;cursor:pointer;font-family:inherit;">📩 طلبات استعادة كلمة السر${badgeHtml}</button>
               <button id="cf-hub-reset" style="width:100%;padding:13px;margin-bottom:10px;border:none;border-radius:12px;background:#3b82f6;color:#fff;font-size:1rem;font-weight:800;cursor:pointer;font-family:inherit;">🛠️ تعيين كلمة سر طبيب أو استقبال</button>`
            : '';

        hub.innerHTML = `
            <div style="background:#1e293b;color:#f8fafc;border:2px solid #10b981;border-radius:20px;padding:26px 22px;width:100%;max-width:410px;text-align:center;position:relative;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
                <button id="cf-hub-close" style="position:absolute;top:14px;left:14px;background:#0f172a;color:#fff;border:1px solid #334155;width:32px;height:32px;border-radius:50%;cursor:pointer;font-weight:bold;">✕</button>
                <div style="font-size:2.1rem;margin-bottom:6px;">⚙️</div>
                <h3 style="margin:0 0 18px;color:#10b981;font-size:1.25rem;">إعدادات الأمان والجلسة</h3>
                ${adminBtnsHtml}
                <button id="cf-hub-pass" style="width:100%;padding:13px;margin-bottom:10px;border:none;border-radius:12px;background:#10b981;color:#fff;font-size:1rem;font-weight:800;cursor:pointer;font-family:inherit;">🔑 تغيير كلمة المرور</button>
                <button id="cf-hub-lock" style="width:100%;padding:13px;border:none;border-radius:12px;background:#ef4444;color:#fff;font-size:1rem;font-weight:800;cursor:pointer;font-family:inherit;">🔒 قفل الجلسة (تسجيل الخروج)</button>
            </div>
        `;

        document.body.appendChild(hub);

        document.getElementById('cf-hub-close').onclick = () => hub.remove();
        hub.addEventListener('click', (e) => { if (e.target === hub) hub.remove(); });

        document.getElementById('cf-hub-pass').onclick = () => {
            hub.remove();
            openChangePasswordModal();
        };
        if (isAdminPage) {
            document.getElementById('cf-hub-requests').onclick = () => {
                hub.remove();
                openAdminResetRequestsModal();
            };
            document.getElementById('cf-hub-reset').onclick = () => {
                hub.remove();
                openAdminResetModal();
            };
        }
        document.getElementById('cf-hub-lock').onclick = () => doLogout();
    }

    // نافذة طلبات الاستعادة الواردة من الأطباء ومكاتب الاستقبال (للأدمن فقط)
    async function openAdminResetRequestsModal() {
        const existing = document.getElementById('cf-pass-modal');
        if (existing) existing.remove();

        const modal = document.createElement('div');
        modal.id = 'cf-pass-modal';
        modal.setAttribute('dir', 'rtl');
        modal.style.cssText =
            'position:fixed;inset:0;z-index:999998;background:rgba(15,23,42,0.84);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Tajawal,Arial,sans-serif;';

        modal.innerHTML = `
            <div style="background:#1e293b;color:#f8fafc;border:2px solid #f59e0b;border-radius:20px;padding:24px 20px;width:100%;max-width:540px;max-height:86vh;overflow-y:auto;text-align:center;position:relative;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
                <button id="cf-rr-close" style="position:absolute;top:14px;left:14px;background:#0f172a;color:#fff;border:1px solid #334155;width:32px;height:32px;border-radius:50%;cursor:pointer;font-weight:bold;">✕</button>
                <h3 style="margin:0 0 6px;color:#fbbf24;font-size:1.25rem;">📩 طلبات استعادة وتفعيل كلمات المرور</h3>
                <p style="margin:0 0 16px;color:#94a3b8;font-size:0.86rem;font-weight:700;">عيّن كلمة مرور جديدة لأي طلب ثم انسخها وأرسلها للطبيب أو الاستقبال</p>
                <div id="cf-rr-body" style="min-height:80px;">جاري التحميل...</div>
            </div>
        `;

        document.body.appendChild(modal);
        document.getElementById('cf-rr-close').onclick = () => modal.remove();
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

        const bodyEl = document.getElementById('cf-rr-body');

        async function loadRequests() {
            try {
                const res = await originalFetch('/api/admin/reset-requests', { credentials: 'same-origin' });
                const data = await res.json();
                if (!res.ok) {
                    bodyEl.innerHTML = `<div style="color:#f87171;font-weight:800;">${escapeHtml(data.error || 'تعذر التحميل')}</div>`;
                    return;
                }

                pendingResetCount = data.pending_count || 0;
                refreshAdminPendingCount();

                if (!data.pending || data.pending.length === 0) {
                    bodyEl.innerHTML = `
                        <div style="padding:26px 12px;color:#94a3b8;font-weight:700;">
                            ✅ لا توجد طلبات استعادة معلقة حالياً.
                        </div>
                    `;
                    return;
                }

                bodyEl.innerHTML = data.pending.map((item) => {
                    const typeBadge = item.account_type === 'doctor' ? '🩺 طبيب' : '🖥️ استقبال';
                    const kindBadge = item.request_kind === 'initial_setup' ? 'تفعيل لأول مرة' : 'نسيت كلمة السر';
                    const timeStr = item.created_at ? new Date(item.created_at).toLocaleString('ar-DZ') : '';
                    const noteHtml = item.requester_note
                        ? `<div style="font-size:0.84rem;color:#e2e8f0;margin:6px 0;">📝 ملاحظة: <strong>${escapeHtml(item.requester_note)}</strong></div>`
                        : '';
                    return `
                        <div class="cf-req-card" data-req-id="${item.id}">
                            <div class="cf-req-head">
                                <div style="font-weight:900;font-size:1rem;color:#fff;">${escapeHtml(item.clinic_name || item.clinic_slug)} <span style="color:#94a3b8;font-size:0.82rem;">(${escapeHtml(item.clinic_slug)})</span></div>
                                <div style="display:flex;gap:6px;">
                                    <span class="cf-req-tag">${typeBadge}</span>
                                    <span class="cf-req-tag warn">${kindBadge}</span>
                                </div>
                            </div>
                            ${noteHtml}
                            <div style="font-size:0.78rem;color:#94a3b8;margin-bottom:10px;">🕒 ${escapeHtml(timeStr)}</div>
                            <div style="display:flex;gap:6px;margin-bottom:8px;">
                                <input type="text" class="cf-rr-input" placeholder="اكتب كلمة مرور جديدة (6 أحرف فأكثر)..."
                                    style="flex:1;padding:10px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:0.95rem;text-align:center;font-family:inherit;">
                                <button type="button" class="cf-rr-gen"
                                    style="padding:10px 12px;border:none;border-radius:10px;background:#334155;color:#fff;font-weight:800;cursor:pointer;font-family:inherit;">🎲 توليد</button>
                            </div>
                            <div class="cf-rr-status" style="font-size:0.84rem;font-weight:800;min-height:18px;margin-bottom:6px;"></div>
                            <div style="display:flex;gap:8px;">
                                <button type="button" class="cf-rr-save"
                                    style="flex:1;padding:10px;border:none;border-radius:10px;background:#10b981;color:#fff;font-weight:800;cursor:pointer;font-family:inherit;">✅ حفظ وتعيين</button>
                                <button type="button" class="cf-rr-del"
                                    style="padding:10px 14px;border:none;border-radius:10px;background:#ef4444;color:#fff;font-weight:800;cursor:pointer;font-family:inherit;">🗑️ تجاهل</button>
                            </div>
                        </div>
                    `;
                }).join('');

                bodyEl.querySelectorAll('.cf-req-card').forEach((card) => {
                    const reqId = Number(card.getAttribute('data-req-id'));
                    const input = card.querySelector('.cf-rr-input');
                    const genBtn = card.querySelector('.cf-rr-gen');
                    const saveBtn = card.querySelector('.cf-rr-save');
                    const delBtn = card.querySelector('.cf-rr-del');
                    const stEl = card.querySelector('.cf-rr-status');

                    genBtn.onclick = () => {
                        input.value = generateReadablePassword(8);
                        input.select();
                    };

                    saveBtn.onclick = async () => {
                        const newPass = input.value.trim();
                        if (newPass.length < 6) {
                            stEl.style.color = '#f87171';
                            stEl.textContent = 'يجب أن تكون كلمة المرور 6 أحرف على الأقل.';
                            return;
                        }
                        saveBtn.disabled = true;
                        saveBtn.textContent = 'جاري الحفظ...';
                        try {
                            const r = await originalFetch('/api/admin/resolve-reset-request', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                credentials: 'same-origin',
                                body: JSON.stringify({ request_id: reqId, new_password: newPass })
                            });
                            const d = await r.json().catch(() => ({}));
                            if (r.ok) {
                                try { await navigator.clipboard.writeText(newPass); } catch {}
                                card.innerHTML = `
                                    <div style="color:#34d399;font-weight:800;margin-bottom:8px;">✔️ ${escapeHtml(d.message || 'تم التعيين بنجاح')}</div>
                                    <div style="background:#1e293b;padding:10px;border-radius:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                        <span style="font-size:1rem;font-weight:900;color:#fbbf24;letter-spacing:1px;">${escapeHtml(newPass)}</span>
                                        <button type="button" class="cf-copy-new" style="padding:7px 12px;border:none;border-radius:8px;background:#3b82f6;color:#fff;font-weight:800;cursor:pointer;font-family:inherit;">📋 نسخ</button>
                                    </div>
                                `;
                                card.querySelector('.cf-copy-new').onclick = async () => {
                                    try { await navigator.clipboard.writeText(newPass); } catch {}
                                    card.querySelector('.cf-copy-new').textContent = '✔️ تم النسخ';
                                };
                                refreshAdminPendingCount();
                            } else {
                                stEl.style.color = '#f87171';
                                stEl.textContent = d.error || 'تعذر الحفظ.';
                                saveBtn.disabled = false;
                                saveBtn.textContent = '✅ حفظ وتعيين';
                            }
                        } catch {
                            stEl.style.color = '#f87171';
                            stEl.textContent = 'تعذر الاتصال بالخادم.';
                            saveBtn.disabled = false;
                            saveBtn.textContent = '✅ حفظ وتعيين';
                        }
                    };

                    delBtn.onclick = async () => {
                        delBtn.disabled = true;
                        await originalFetch(`/api/admin/reset-requests/${reqId}`, {
                            method: 'DELETE',
                            credentials: 'same-origin'
                        });
                        loadRequests();
                    };
                });
            } catch {
                bodyEl.innerHTML = '<div style="color:#f87171;font-weight:800;">تعذر الاتصال بالخادم.</div>';
            }
        }

        loadRequests();
    }

    function openChangePasswordModal() {
        const existing = document.getElementById('cf-pass-modal');
        if (existing) existing.remove();

        const titles = {
            admin: '🔑 تغيير كلمة مرور الأدمن',
            doctor: '🔑 تغيير كلمة مرور الطبيب',
            reception: '🔑 تغيير كلمة مرور مكتب الاستقبال'
        };

        const modal = document.createElement('div');
        modal.id = 'cf-pass-modal';
        modal.setAttribute('dir', 'rtl');
        modal.style.cssText =
            'position:fixed;inset:0;z-index:999998;background:rgba(15,23,42,0.82);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Tajawal,Arial,sans-serif;';

        modal.innerHTML = `
            <div style="background:#1e293b;color:#f8fafc;border:2px solid #10b981;border-radius:20px;padding:26px 22px;width:100%;max-width:410px;text-align:center;position:relative;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
                <button id="cf-pm-close" style="position:absolute;top:14px;left:14px;background:#0f172a;color:#fff;border:1px solid #334155;width:32px;height:32px;border-radius:50%;cursor:pointer;font-weight:bold;">✕</button>
                <h3 style="margin:0 0 16px;color:#10b981;font-size:1.25rem;">${titles[PAGE_TYPE]}</h3>
                <input id="cf-pm-curr" type="password" autocomplete="current-password" placeholder="كلمة المرور الحالية..."
                    style="width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:1rem;text-align:center;margin-bottom:10px;outline:none;font-family:inherit;">
                <input id="cf-pm-new" type="password" autocomplete="new-password" placeholder="كلمة المرور الجديدة (6 أحرف فأكثر)..."
                    style="width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:1rem;text-align:center;margin-bottom:10px;outline:none;font-family:inherit;">
                <input id="cf-pm-conf" type="password" autocomplete="new-password" placeholder="تأكيد كلمة المرور الجديدة..."
                    style="width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:1rem;text-align:center;margin-bottom:10px;outline:none;font-family:inherit;">
                <div id="cf-pm-msg" style="font-size:0.88rem;font-weight:800;min-height:22px;margin-bottom:10px;"></div>
                <button id="cf-pm-save"
                    style="width:100%;padding:13px;border:none;border-radius:12px;background:#10b981;color:#fff;font-size:1rem;font-weight:800;cursor:pointer;font-family:inherit;">
                    💾 حفظ كلمة المرور الجديدة
                </button>
            </div>
        `;

        document.body.appendChild(modal);

        document.getElementById('cf-pm-close').onclick = () => modal.remove();
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

        const saveBtn = document.getElementById('cf-pm-save');
        const msgBox = document.getElementById('cf-pm-msg');

        saveBtn.addEventListener('click', async () => {
            const current_password = document.getElementById('cf-pm-curr').value;
            const new_password = document.getElementById('cf-pm-new').value;
            const conf = document.getElementById('cf-pm-conf').value;

            if (!current_password || !new_password) {
                msgBox.style.color = '#f87171';
                msgBox.textContent = 'يرجى ملء جميع الحقول.';
                return;
            }
            if (new_password.length < 6) {
                msgBox.style.color = '#f87171';
                msgBox.textContent = 'يجب أن تكون كلمة المرور الجديدة 6 أحرف على الأقل.';
                return;
            }
            if (new_password !== conf) {
                msgBox.style.color = '#f87171';
                msgBox.textContent = 'كلمتا المرور الجديدتان غير متطابقتين.';
                return;
            }

            saveBtn.disabled = true;
            saveBtn.textContent = 'جاري الحفظ...';

            try {
                const res = await originalFetch('/api/auth/change-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({
                        page: PAGE_TYPE,
                        clinic_slug: getClinicSlug(),
                        current_password,
                        new_password
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok) {
                    msgBox.style.color = '#34d399';
                    msgBox.textContent = '✔️ ' + (data.message || 'تم التغيير بنجاح');
                    setTimeout(() => modal.remove(), 1200);
                } else {
                    msgBox.style.color = '#f87171';
                    msgBox.textContent = data.error || 'تعذر تغيير كلمة المرور.';
                    saveBtn.disabled = false;
                    saveBtn.textContent = '💾 حفظ كلمة المرور الجديدة';
                }
            } catch (e) {
                msgBox.style.color = '#f87171';
                msgBox.textContent = 'تعذر الاتصال بالخادم.';
                saveBtn.disabled = false;
                saveBtn.textContent = '💾 حفظ كلمة المرور الجديدة';
            }
        });
    }

    // نافذة تعيين كلمة مرور مباشرة لأي طبيب أو مكتب استقبال مع قائمة جاهزة للعيادات
    async function openAdminResetModal() {
        const existing = document.getElementById('cf-pass-modal');
        if (existing) existing.remove();

        const modal = document.createElement('div');
        modal.id = 'cf-pass-modal';
        modal.setAttribute('dir', 'rtl');
        modal.style.cssText =
            'position:fixed;inset:0;z-index:999998;background:rgba(15,23,42,0.82);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Tajawal,Arial,sans-serif;';

        modal.innerHTML = `
            <div style="background:#1e293b;color:#f8fafc;border:2px solid #3b82f6;border-radius:20px;padding:26px 22px;width:100%;max-width:440px;text-align:center;position:relative;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
                <button id="cf-rm-close" style="position:absolute;top:14px;left:14px;background:#0f172a;color:#fff;border:1px solid #334155;width:32px;height:32px;border-radius:50%;cursor:pointer;font-weight:bold;">✕</button>
                <h3 style="margin:0 0 12px;color:#3b82f6;font-size:1.2rem;">🛠️ تعيين كلمة مرور طبيب أو استقبال</h3>
                <select id="cf-rm-type"
                    style="width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:0.98rem;margin-bottom:10px;outline:none;font-family:inherit;font-weight:700;">
                    <option value="doctor">🩺 حساب الطبيب</option>
                    <option value="reception">🖥️ حساب مكتب الاستقبال</option>
                </select>
                <select id="cf-rm-picker"
                    style="width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:0.95rem;margin-bottom:10px;outline:none;font-family:inherit;font-weight:700;">
                    <option value="">جاري تحميل العيادات والأطباء...</option>
                </select>
                <input id="cf-rm-slug" type="text" placeholder="أو اكتب رابط الطبيب/العيادة يدوياً..."
                    style="width:100%;box-sizing:border-box;padding:11px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:0.95rem;text-align:center;margin-bottom:10px;outline:none;font-family:inherit;">
                <div style="display:flex;gap:6px;margin-bottom:10px;">
                    <input id="cf-rm-pass" type="text" placeholder="كلمة المرور الجديدة (6 أحرف فأكثر)..."
                        style="flex:1;box-sizing:border-box;padding:12px;border-radius:12px;border:2px solid #334155;background:#0f172a;color:#fff;font-size:1rem;text-align:center;outline:none;font-family:inherit;">
                    <button id="cf-rm-gen" type="button"
                        style="padding:12px 14px;border:none;border-radius:12px;background:#334155;color:#fff;font-weight:800;cursor:pointer;font-family:inherit;">🎲 توليد</button>
                </div>
                <div id="cf-rm-msg" style="font-size:0.88rem;font-weight:800;min-height:22px;margin-bottom:10px;"></div>
                <button id="cf-rm-save"
                    style="width:100%;padding:13px;border:none;border-radius:12px;background:#3b82f6;color:#fff;font-size:1rem;font-weight:800;cursor:pointer;font-family:inherit;">
                    💾 حفظ ونسخ كلمة المرور
                </button>
            </div>
        `;

        document.body.appendChild(modal);

        document.getElementById('cf-rm-close').onclick = () => modal.remove();
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

        const typeSelect = document.getElementById('cf-rm-type');
        const picker = document.getElementById('cf-rm-picker');
        const slugInput = document.getElementById('cf-rm-slug');
        const passInput = document.getElementById('cf-rm-pass');
        const saveBtn = document.getElementById('cf-rm-save');
        const msgBox = document.getElementById('cf-rm-msg');

        let clinicsData = [];

        function renderPickerOptions() {
            const mode = typeSelect.value;
            const opts = ['<option value="">-- اختر من القائمة --</option>'];
            if (mode === 'reception') {
                for (const c of clinicsData) {
                    opts.push(`<option value="${escapeHtml(c.slug)}">🏥 ${escapeHtml(c.name)} (${escapeHtml(c.slug)})</option>`);
                }
            } else {
                for (const c of clinicsData) {
                    if (Array.isArray(c.sub_doctors) && c.sub_doctors.length > 0) {
                        for (const d of c.sub_doctors) {
                            opts.push(`<option value="${escapeHtml(d.slug)}">🩺 ${escapeHtml(d.name)} — ${escapeHtml(c.name)} (${escapeHtml(d.slug)})</option>`);
                        }
                    } else {
                        opts.push(`<option value="${escapeHtml(c.slug)}">🩺 ${escapeHtml(c.name)} (${escapeHtml(c.slug)})</option>`);
                    }
                }
            }
            picker.innerHTML = opts.join('');
        }

        try {
            const cRes = await originalFetch('/api/admin/clinics', { credentials: 'same-origin' });
            if (cRes.ok) {
                clinicsData = await cRes.json();
                renderPickerOptions();
            } else {
                picker.innerHTML = '<option value="">اكتب الرابط يدوياً بالأسفل</option>';
            }
        } catch {
            picker.innerHTML = '<option value="">اكتب الرابط يدوياً بالأسفل</option>';
        }

        typeSelect.addEventListener('change', () => {
            slugInput.value = '';
            renderPickerOptions();
        });
        picker.addEventListener('change', () => {
            if (picker.value) slugInput.value = picker.value;
        });
        document.getElementById('cf-rm-gen').onclick = () => {
            passInput.value = generateReadablePassword(8);
            passInput.select();
        };

        saveBtn.addEventListener('click', async () => {
            const target_type = typeSelect.value;
            const clinic_slug = (slugInput.value || picker.value || '').trim();
            const new_password = passInput.value.trim();

            if (!clinic_slug || new_password.length < 6) {
                msgBox.style.color = '#f87171';
                msgBox.textContent = 'اختر العيادة/الطبيب وأدخل كلمة مرور لا تقل عن 6 أحرف.';
                return;
            }

            saveBtn.disabled = true;
            saveBtn.textContent = 'جاري التحديث...';

            try {
                const res = await originalFetch('/api/admin/reset-staff-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({ target_type, clinic_slug, new_password })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok) {
                    try { await navigator.clipboard.writeText(new_password); } catch {}
                    msgBox.style.color = '#34d399';
                    msgBox.textContent = '✔️ ' + (data.message || 'تم التحديث بنجاح') + ' (تم نسخ كلمة المرور)';
                    refreshAdminPendingCount();
                    setTimeout(() => modal.remove(), 1800);
                } else {
                    msgBox.style.color = '#f87171';
                    msgBox.textContent = data.error || 'تعذر التحديث.';
                    saveBtn.disabled = false;
                    saveBtn.textContent = '💾 حفظ ونسخ كلمة المرور';
                }
            } catch (e) {
                msgBox.style.color = '#f87171';
                msgBox.textContent = 'تعذر الاتصال بالخادم.';
                saveBtn.disabled = false;
                saveBtn.textContent = '💾 حفظ ونسخ كلمة المرور';
            }
        });
    }

    function findExistingSettingsContainer() {
        const candidates = document.querySelectorAll(
            '#settings, #settingsSection, #settings-section, #settingsTab, #tab-settings, #sec-settings, #view-settings, #settingsView, [id*="setting" i]'
        );
        for (const el of candidates) {
            if (!el) continue;
            if (el.tagName !== 'DIV' && el.tagName !== 'SECTION') continue;
            if (el.classList.contains('nav-item')) continue;
            if (el.closest('.sidebar, header, #cf-sec-overlay, #cf-pass-modal, #cf-settings-hub')) continue;
            if (el.children.length > 0) return el;
        }
        return null;
    }

    function hideOldDoctorPasswordPanel(container) {
        if (!isDoctorPage || !container) return;

        const allControls = Array.from(container.querySelectorAll('input, select, textarea'))
            .filter((el) => !el.closest('#cf-settings-security-card'));

        const passInputs = allControls.filter((el) => {
            if (el.tagName !== 'INPUT') return false;
            if (el.type === 'password') return true;
            const meta = `${el.id || ''} ${el.name || ''} ${el.placeholder || ''}`;
            return /pass|كلمة\s*(السر|المرور)/i.test(meta);
        });

        const passSet = new Set(passInputs);
        const hiddenNodes = new Set();

        for (const inp of passInputs) {
            let target = inp;
            let curr = inp.parentElement;

            while (curr && curr !== container && curr !== document.body) {
                if (curr.id === 'cf-settings-security-card') break;
                const controls = Array.from(curr.querySelectorAll('input, select, textarea'));
                const hasOtherControls = controls.some((c) => !passSet.has(c) && c.type !== 'hidden');
                if (hasOtherControls) break;
                if (curr.querySelectorAll('button').length > 3) break;
                target = curr;
                curr = curr.parentElement;
            }

            if (target && target !== container && !hiddenNodes.has(target)) {
                target.style.display = 'none';
                hiddenNodes.add(target);
            }
        }
    }

    function mountSecurityInSettings() {
        injectSecurityStyles();

        const settingsContainer = findExistingSettingsContainer();
        if (settingsContainer) {
            hideOldDoctorPasswordPanel(settingsContainer);

            if (document.getElementById('cf-settings-security-card')) return;

            const card = document.createElement('div');
            card.id = 'cf-settings-security-card';
            card.innerHTML = `
                <h3>🔐 الأمان وكلمة المرور وإدارة الجلسة</h3>
                <div class="cf-sec-card-actions">
                    <button type="button" class="cf-sec-action-btn pass" id="cf-card-change-pass">🔑 تغيير كلمة المرور</button>
                    ${isAdminPage ? '<button type="button" class="cf-sec-action-btn reset" id="cf-card-reset-staff">🛠️ كلمة سر طبيب/استقبال</button>' : ''}
                    <button type="button" class="cf-sec-action-btn lock" id="cf-card-lock-session">🔒 قفل الجلسة (تسجيل الخروج)</button>
                </div>
            `;
            settingsContainer.appendChild(card);

            document.getElementById('cf-card-change-pass').addEventListener('click', openChangePasswordModal);
            if (isAdminPage) {
                document.getElementById('cf-card-reset-staff').addEventListener('click', openAdminResetModal);
            }
            document.getElementById('cf-card-lock-session').addEventListener('click', doLogout);
            return;
        }

        const firstNavItem = document.querySelector('.sidebar .nav-item');
        if (firstNavItem && firstNavItem.parentElement) {
            if (document.getElementById('cf-nav-settings-item')) return;
            const navItem = document.createElement('div');
            navItem.id = 'cf-nav-settings-item';
            navItem.className = 'nav-item';
            navItem.textContent = '⚙️ الإعدادات والأمان';
            navItem.addEventListener('click', openSettingsHubModal);
            firstNavItem.parentElement.appendChild(navItem);
            return;
        }

        const headerTarget = document.querySelector('header .controls, .controls, header');
        if (headerTarget) {
            if (document.getElementById('cf-header-settings-btn')) return;
            const btn = document.createElement('button');
            btn.id = 'cf-header-settings-btn';
            btn.type = 'button';
            btn.textContent = '⚙️ الإعدادات';
            btn.addEventListener('click', openSettingsHubModal);
            headerTarget.appendChild(btn);

            if (isAdminPage) {
                refreshAdminPendingCount();
                setInterval(refreshAdminPendingCount, 45000);
            }
        }
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            const hub = document.getElementById('cf-settings-hub');
            const pm = document.getElementById('cf-pass-modal');
            if (pm) pm.remove();
            else if (hub) hub.remove();
        }
    });

    const originalFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
        const nextInit = Object.assign({ credentials: 'same-origin' }, init || {});
        const res = await originalFetch(input, nextInit);
        if (res.status === 401) {
            const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
            if (
                !url.includes('/api/admin/login') &&
                !url.includes('/api/auth/') &&
                !url.includes('/api/doctor/verify-password')
            ) {
                verifySessionOnLoad('انتهت الجلسة أو يلزم تسجيل الدخول للمتابعة.');
            }
        }
        return res;
    };

    async function verifySessionOnLoad(reasonMsg) {
        try {
            const slug = getClinicSlug();
            const res = await originalFetch(
                `/api/auth/me?page=${encodeURIComponent(PAGE_TYPE)}&clinic=${encodeURIComponent(slug)}`,
                { credentials: 'same-origin' }
            );
            const data = await res.json();

            if (data.notFound) return;

            if (!data.authorized) {
                showAuthOverlay({
                    needsSetup: Boolean(data.needsSetup),
                    reasonMsg: reasonMsg || ''
                });
            } else {
                mountSecurityInSettings();
            }
        } catch (e) {
            showAuthOverlay({ needsSetup: false, reasonMsg: 'تعذر التحقق من الجلسة.' });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => verifySessionOnLoad(''));
    } else {
        verifySessionOnLoad('');
    }
})();