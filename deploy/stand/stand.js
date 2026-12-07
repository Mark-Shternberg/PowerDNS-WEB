(() => {
    'use strict';

    const page = document.body.dataset.standPage;
    const lang = document.documentElement.lang === 'en' ? 'en' : 'ru';
    const local = (ru, en) => lang === 'ru' ? ru : en;
    const storageKey = 'powerdns-web:ui-stand:v1';
    const demo = JSON.parse(document.getElementById('stand-data').textContent);
    let state = demo;
    try { state = JSON.parse(localStorage.getItem(storageKey)) ?? demo; } catch {}
    const save = () => localStorage.setItem(storageKey, JSON.stringify(state));
    const query = new URLSearchParams(location.search);
    const zoneName = query.get('zoneName') || state.zones[0]?.name;
    const activeZone = state.zones.find(zone => zone.name === zoneName);
    const $ = (selector, root = document) => root.querySelector(selector);
    const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    function view(name, parameters = {}, language = lang) {
        const search = new URLSearchParams(parameters).toString();
        return '/' + language + '/' + name + '.html' + (search ? '?' + search : '');
    }

    function linkToStand(anchor) {
        const url = new URL(anchor.href);
        if (url.origin !== location.origin) return;
        const path = url.pathname.toLowerCase();
        if (path === '/setculture') {
            anchor.href = view(page, query, url.searchParams.get('culture') === 'en' ? 'en' : 'ru');
        } else if (path === '/zones/axfr') {
            anchor.href = view('axfr', { zoneName });
        } else if (path.startsWith('/zone/')) {
            anchor.href = view('records', { zoneName: decodeURIComponent(url.pathname.slice(6)) });
        } else if (path === '/' || path === '/index') {
            anchor.href = view('index');
        } else if (['/zones', '/recursor', '/users', '/settings', '/logs', '/login'].includes(path)) {
            anchor.href = view(path.slice(1));
        }
    }

    all('a[href]').forEach(linkToStand);
    const badge = document.createElement('span');
    badge.className = 'badge text-bg-secondary ms-2';
    badge.textContent = local('UI-стенд', 'UI demo');
    badge.title = local('Изменения хранятся в этом браузере', 'Changes are stored in this browser');
    $('.app-brand')?.append(badge);

    const savedMessage = () => {
        sessionStorage.setItem(storageKey + ':message', local('Изменения сохранены в браузере.', 'Changes saved in this browser.'));
        location.reload();
    };

    function renderZones() {
        const body = $('#main_table tbody');
        const templates = all('tr', body);
        if (!templates.length) return;
        body.replaceChildren(...state.zones.map(zone => {
            const row = templates[0].cloneNode(true);
            const [domain, primary, type, dnssec, serial] = row.cells;
            const link = $('a', domain);
            link.textContent = zone.name;
            link.href = view('records', { zoneName: zone.name });
            primary.firstElementChild.textContent = zone.masters.join(', ') || '–';
            const typeLabel = { Master: local('Основная','Primary'), Slave: local('Вторичная','Secondary'), Native: 'Native' };
            type.firstElementChild.className = 'badge text-primary-emphasis bg-primary-subtle';
            type.firstElementChild.textContent = typeLabel[zone.kind] || zone.kind;
            dnssec.innerHTML = templates[zone.dnssec ? 0 : 1].cells[3].innerHTML;
            const keys = $('.js-keys', dnssec);
            if (keys) keys.dataset.zone = zone.name;
            serial.firstElementChild.textContent = zone.serial;
            Object.assign($('.js-edit', row).dataset, {
                name: zone.name, kind: zone.kind, master: zone.masters.join(', '),
                dnssec: zone.dnssec ? 'Enabled' : 'Disabled', serial: zone.serial
            });
            $('a.zone-axfr', row).href = view('axfr', { zoneName: zone.name });
            $('[data-bs-target="#confirmDeleteModal"]', row).dataset.name = zone.name;
            return row;
        }));
    }

    function mutateZone(form) {
        const data = new FormData(form);
        if (form.getAttribute('action')?.includes('DeleteZone')) {
            state.zones = state.zones.filter(zone => zone.name !== data.get('name'));
            state.forwardZones = state.forwardZones.filter(zone => zone.name !== data.get('name'));
            delete state.axfr[data.get('name')];
            return true;
        }

        const mode = data.get('Mode');
        let name = String(data.get('name') || '').trim().toLowerCase();
        if (mode === 'add-reverse') {
            const prefix = String(data.get('revprefix') || '').trim();
            const parts = prefix.replace(/\.$/, '').split('.');
            if (parts.length !== 3 || parts.some(part => !/^\d{1,3}$/.test(part) || +part > 255)) {
                showToast('danger', local('Укажите три октета IPv4.', 'Enter three IPv4 octets.'));
                return false;
            }
            name = parts.reverse().join('.') + '.in-addr.arpa.';
        }
        if (name && !name.endsWith('.')) name += '.';
        const zone = state.zones.find(item => item.name === name);
        const kind = data.get('kind');
        const update = {
            kind, dnssec: kind !== 'Slave' && data.get('dnssec') === 'Enabled',
            masters: kind === 'Slave' ? String(data.get('Master') || '').split(',').map(ip => ip.trim()).filter(Boolean) : []
        };
        if (mode === 'edit' && zone) {
            Object.assign(zone, update);
            return true;
        }
        if (!name || zone) {
            showToast('danger', local('Проверьте имя зоны. Оно должно быть уникальным.', 'Enter a unique zone name.'));
            return false;
        }
        const rrsets = [{name, type:'SOA', ttl:3600, records:[{content:'ns1.' + name + ' hostmaster.' + name + ' 1 10800 3600 604800 3600'}]}];
        state.zones.push({ id:name, name, serial:1, rrsets, ...update });
        return true;
    }

    function renderRecords() {
        const workspace = $('#recordWorkspace');
        if (!activeZone) {
            $('#recordEditor').hidden = true;
            $('#recordGroups').replaceChildren();
            $('#recordEmpty').hidden = false;
            $('#recordEmpty').textContent = local('Зона не найдена.', 'Zone not found.');
            return;
        }
        const apex = activeZone.name.replace(/\.$/, '');
        workspace.dataset.zone = apex;
        workspace.dataset.user = 'stand';
        $('.domain-title', workspace).textContent = apex;
        const axfr = $('a.btn', workspace);
        if (axfr) axfr.href = view('axfr', {zoneName: activeZone.name});

        const container = $('#recordGroups');
        const groupTemplate = $('.record-group', container).cloneNode(true);
        const rowTemplate = $('[data-record-action="delete"]', container).closest('tr').cloneNode(true);
        const rootLabel = $('.record-group-name', groupTemplate).textContent;
        const groups = new Map();
        for (const rrset of activeZone.rrsets) {
            const owner = rrset.name === activeZone.name ? '@' : rrset.name.slice(0, -activeZone.name.length - 1);
            if (!groups.has(owner)) groups.set(owner, []);
            groups.get(owner).push(rrset);
        }
        const readonly = activeZone.kind === 'Slave';
        if (readonly) {
            $('#recordEditor').hidden = true;
            const notice = document.createElement('p');
            notice.className = 'alert alert-info';
            notice.textContent = local('Вторичная зона. Записи доступны для просмотра.', 'Secondary zone. Its records are read-only.');
            workspace.insertBefore(notice, $('.record-list', workspace));
        }

        container.replaceChildren(...Array.from(groups.entries(), ([owner, rrsets]) => {
            const group = groupTemplate.cloneNode(true);
            group.dataset.group = owner;
            group.open = owner === '@';
            $('.record-group-name', group).textContent = owner === '@' ? rootLabel : owner;
            $('.record-owner', group).textContent = rrsets[0].name;
            $('table', group).ariaLabel = owner;
            const rows = rrsets.flatMap(rrset => rrset.records.map(record => {
                const row = rowTemplate.cloneNode(true);
                row.dataset.name = rrset.name;
                row.dataset.type = rrset.type;
                $('.record-type-label', row).textContent = rrset.type;
                $('code', row).textContent = record.content;
                $('.record-ttl', row).textContent = rrset.ttl;
                $('.btn-copy', row).dataset.value = record.content;
                for (const button of all('[data-record-action]', row)) {
                    if (readonly || (rrset.type === 'SOA' && button.dataset.recordAction === 'delete')) button.remove();
                    else Object.assign(button.dataset, { name: rrset.name, type: rrset.type, value: record.content, ttl: rrset.ttl });
                }
                return row;
            }));
            $('[data-count]', group).textContent = rows.length;
            $('tbody', group).replaceChildren(...rows);
            return group;
        }));
        $('#recordEmpty').hidden = groups.size > 0;
        const choices = $('#existingOwners');
        if (choices) {
            choices.replaceChildren(...Array.from(groups.keys(), owner => new Option(owner)));
        }
    }

    function mutateRecord(form) {
        if (!activeZone || activeZone.kind === 'Slave') return false;
        const handler = new URL(form.action).searchParams.get('handler');
        const data = new FormData(form);
        const field = name => String(data.get(name) || '').trim();
        const subdomain = field('Subdomain');
        let name = field('Name') || (subdomain && subdomain !== '@' ? subdomain.replace(/\.$/, '') + '.' : '') + activeZone.name;
        const type = field('Type') || field('RecordType') || 'A';
        let value = field('Value');
        const ttl = Number(field('Ttl') || 3600);
        const rrset = activeZone.rrsets.find(record => record.name === name && record.type === type);
        if (handler === 'DeleteRecord') {
            if (!rrset || type === 'SOA') return false;
            rrset.records = rrset.records.filter(record => record.content !== value);
            if (!rrset.records.length) activeZone.rrsets.splice(activeZone.rrsets.indexOf(rrset), 1);
        } else {
            if (handler === 'AddSubdomain') value = state.settings?.PowerDNS?.Default_A || '192.0.2.10';
            else if (type === 'TXT') value = JSON.stringify(field('TxtValue') || value);
            else if (type === 'NS') value = field('NsTarget') || value;
            else if (type === 'HTTPS') value = field('HttpsValue') || value;
            else if (type === 'MX') value = [field('MxPriority'), value].join(' ');
            else if (type === 'SRV') value = ['SrvPriority', 'SrvWeight', 'SrvPort'].map(field).concat(value).join(' ');
            else if (type === 'SOA') value = [field('SoaNs'), field('SoaEmail'), activeZone.serial + 1,
                ...['SoaRefresh','SoaRetry','SoaExpire','SoaMinimumTtl'].map(field)].join(' ');

            if (handler === 'EditRecord') {
                const record = rrset?.records.find(item => item.content === data.get('OldValue'));
                if (!record) return false;
                record.content = value;
                rrset.ttl = ttl;
            } else if (rrset) {
                if (rrset.records.some(item => item.content === value)) {
                    showToast('warning', local('Такая запись уже существует.', 'This record already exists.'));
                    return false;
                }
                rrset.records.push({content:value});
            } else {
                activeZone.rrsets.push({name, type, ttl, records:[{content:value}]});
            }
        }
        activeZone.serial++;
        return true;
    }

    function renderForwardZones() {
        const list = $('#forwardZonesTable');
        const template = $('tr', list);
        if (!template) return;
        const options = $('#availableZones');
        const available = state.zones.filter(zone => !state.forwardZones.some(item => item.name === zone.name));
        const emptyOption = options.querySelector('option').textContent;
        options.replaceChildren(...(available.length ?
            available.map(zone => new Option(zone.name, zone.name)) : [new Option(emptyOption, '')]));
        options.disabled = !available.length;
        $('button[onclick="addForwardZone()"]')?.toggleAttribute('disabled', !available.length);
        list.replaceChildren(...state.forwardZones.map(zone => {
            const row = template.cloneNode(true);
            row.cells[0].firstElementChild.textContent = zone.name;
            row.cells[1].firstElementChild.textContent = zone.servers.join(', ');
            Object.assign($('.js-edit-zone', row).dataset, {
                zoneId: zone.id, zoneName: zone.name, forwardTo: JSON.stringify(zone.servers)
            });
            Object.assign($('.js-remove-zone', row).dataset, {zoneId: zone.id, zoneName: zone.name});
            return row;
        }));
    }

    function renderUsers() {
        const body = $('table tbody');
        const template = $('tr', body);
        if (!template) return;
        body.replaceChildren(...state.users.map(user => {
            const row = template.cloneNode(true);
            row.cells[0].firstElementChild.textContent = user.username;
            $('.js-role-display', row).textContent = user.role === 'Administrator'
                ? local('Администратор', 'Administrator') : local('Только чтение', 'Read only');
            $('.js-role-editor', row).value = user.role;
            all('[data-id]', row).forEach(button => button.dataset.id = user.username);
            return row;
        }));
    }

    function renderSettings() {
        if (!state.settings) return;
        const { MySQL, PowerDNS, Recursor } = state.settings;
        const values = {
            mysqlServer: MySQL.Server, mysqlUser: MySQL.User, mysqlDatabase: MySQL.Database,
            pdnsUrl: PowerDNS.Url, pdnsDefaultA: PowerDNS.Default_A, pdnsSoaNs: PowerDNS.SOA?.Ns,
            pdnsSoaMail: PowerDNS.SOA?.Mail, recursorStatus: Recursor.Enabled, recursorUrl: Recursor.Url
        };
        for (const [id, value] of Object.entries(values)) {
            const input = document.getElementById(id);
            if (input) input.value = value || '';
        }
    }

    if (page === 'zones') renderZones();
    else if (page === 'records') renderRecords();
    else if (page === 'recursor') renderForwardZones();
    else if (page === 'users') renderUsers();
    else if (page === 'settings') renderSettings();
    else if (page === 'login') $('#returnUrl').value = view('zones');
    else if (page === 'axfr') {
        $('.domain-title').textContent = zoneName || '';
        $('#AllowedSources').value = (state.axfr[zoneName] || []).join('\n');
        if (!activeZone) $('form.compact-form').hidden = true;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const message = sessionStorage.getItem(storageKey + ':message');
        if (message) {
            sessionStorage.removeItem(storageKey + ':message');
            showToast('success', message);
        }
        document.addEventListener('submit', event => {
            if (event.defaultPrevented) return;
            const form = event.target;
            if (new URL(form.action).pathname === '/logout') {
                event.preventDefault();
                location.assign(view('login'));
                return;
            }

            let result;
            if (page === 'zones' && (form.id === 'zoneForm' || form.action.includes('handler=DeleteZone'))) {
                event.preventDefault();
                result = mutateZone(form);
            } else if (page === 'records' && form.hasAttribute('data-record-form')) {
                event.preventDefault();
                result = mutateRecord(form);
            } else if (page === 'axfr' && form.matches('form.compact-form')) {
                event.preventDefault();
                if (activeZone) {
                    const values = $('#AllowedSources').value.split(/[,\r\n]/).map(value => value.trim()).filter(Boolean);
                    state.axfr[zoneName] = [...new Set(values)];
                    result = true;
                }
            }
            if (result) {
                save();
                savedMessage();
            }
        });
    });

    const uptimeStart = Date.now();
    const nativeFetch = window.fetch.bind(window);
    const success = (extra = {}) => ({ success: true, ...extra });
    const error = (ru, en) => ({ success: false, message: local(ru, en) });

    window.fetch = async (input, options) => {
        const url = new URL(input instanceof Request ? input.url : input, location.href);
        const handler = url.searchParams.get('handler')?.toLowerCase();
        if (url.origin !== location.origin || !handler) return nativeFetch(input, options);
        const data = options?.body ? JSON.parse(options.body) : {};
        let result;
        switch (handler) {
            case 'stats': {
                const uptime = Math.floor((Date.now() - uptimeStart) / 1000);
                result = success({
                    uptime, totalQueries:120 + uptime, recursorUptime:uptime, recursorCacheHits:88, recursorCacheMisses:32,
                    noerrorQueries:[{name:'sandbox.test.',value:42}], nxdomainQueries:[],
                    queries:[{name:'www.sandbox.test.',value:67}], topQueries:[], topRemotes:[]
                });
                break;
            }
            case 'logs':
                result = success({authoritativeLogs: local('Тестовый журнал UI-стенда\n','UI stand sample log\n') +
                    state.zones.map(zone => 'Zone: ' + zone.name).join('\n')});
                break;
            case 'dnsseckeys':
                result = success({keys:[{id:1,algorithm:'ECDSAP256SHA256',bits:256,dnskey:'257 3 13 STANDKEY',
                    ds:['10000 13 2 0123456789ABCDEF']}]});
                break;
            case 'login':
                result = data.username && data.password ? success() : error('Введите логин и пароль.', 'Enter a username and password.');
                break;
            case 'savesettings':
                state.settings = data;
                // Credentials typed into a demo form should not be stored.
                if (state.settings.MySQL) state.settings.MySQL.Password = '';
                if (state.settings.PowerDNS) state.settings.PowerDNS.Api_Key = '';
                if (state.settings.Recursor) state.settings.Recursor.Api_Key = '';
                save();
                result = success();
                break;
            case 'addforwardzone':
                if (!data.Zone || state.forwardZones.some(zone => zone.id === data.Zone)) {
                    result = error('Зона уже добавлена или не выбрана.', 'Select a zone that is not already forwarded.');
                    break;
                }
                state.forwardZones.push({id:data.Zone, name:data.Zone, servers:['127.0.0.1:5300']});
                save();
                result = success();
                break;
            case 'editzone': {
                const zone = state.forwardZones.find(item => item.id === data.Id);
                if (!zone) { result = error('Зона не найдена.', 'Zone not found.'); break; }
                zone.servers = String(data.DnsServers || '').split(',').map(value => value.trim()).filter(Boolean);
                save();
                result = success();
                break;
            }
            case 'removeforwardzone':
                state.forwardZones = state.forwardZones.filter(zone => zone.id !== data.Id);
                save();
                result = success();
                break;
            case 'add_new_user':
                if (state.users.some(user => user.username === data.username)) {
                    result = error('Пользователь уже существует.', 'The user already exists.');
                    break;
                }
                state.users.push({username:data.username, role:data.role});
                save();
                result = success();
                break;
            case 'update_user': {
                const user = state.users.find(item => item.username === data.username);
                if (!user) { result = error('Пользователь не найден.', 'User not found.'); break; }
                user.role = data.role;
                save();
                result = success();
                break;
            }
            case 'delete_user':
                if (data.username === 'demo') {
                    result = error('Демо-пользователь нужен для стенда.', 'The demo account is required by the stand.');
                    break;
                }
                state.users = state.users.filter(user => user.username !== data.username);
                save();
                result = success();
                break;
            default:
                result = error('Это действие не доступно на UI-стенде.', 'This action is unavailable on the UI stand.');
        }
        return Response.json(result);
    };
})();
