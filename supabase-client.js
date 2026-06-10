// =====================================================
// Supabase 客户端 - 全站数据持久化层 (纯 fetch 版)
// =====================================================
const SUPABASE_URL = 'https://jegmqyoauyfpyfxnvujb.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_LKqMSKgoIdnfRl21oY_bcg_4QBaql7o';

// 通用 REST API 调用
async function dbQuery(table, options = {}) {
    const url = `${SUPABASE_URL}/rest/v1/${table}${options.query ? '?' + options.query : ''}`;
    const headers = {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': options.prefer || 'return=representation'
    };
    const fetchOptions = {
        method: options.method || 'GET',
        headers: headers
    };
    if (options.body) fetchOptions.body = JSON.stringify(options.body);

    const res = await fetch(url, fetchOptions);
    const text = await res.text();
    let data = null;
    if (text) {
        try { data = JSON.parse(text); } catch (e) { data = text; }
    }
    if (!res.ok) {
        return { data: null, error: { message: data?.message || res.statusText, code: res.status, details: data } };
    }
    return { data, error: null };
}

// =====================================================
// 工具函数
// =====================================================
function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

function showToast(msg, type = 'info') {
    const existing = document.getElementById('global-toast');
    if (existing) existing.remove();
    const t = document.createElement('div');
    t.id = 'global-toast';
    t.className = 'toast toast-' + type;
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3000);
}

function escapeHtml(s) {
    if (s == null) return '';
    return String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function formatDate(timestamp) {
    if (!timestamp) return '-';
    const d = new Date(timestamp);
    return d.toLocaleString('zh-CN', { hour12: false });
}

async function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function formatMoney(n, decimals = 2) {
    const v = parseFloat(n) || 0;
    return '$' + v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function formatBigNumber(n) {
    const v = parseFloat(n) || 0;
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(2) + 'K';
    return v.toFixed(2);
}

function generateKLineData(basePrice) {
    const points = [];
    let price = basePrice * (0.95 + Math.random() * 0.1);
    const now = Date.now();
    for (let i = 30; i >= 0; i--) {
        price = price * (0.97 + Math.random() * 0.06);
        points.push({ time: now - i * 3600 * 1000, price });
    }
    return points;
}

// =====================================================
// 用户认证
// =====================================================
const Auth = {
    async register(username, email, password, phone = '') {
        // 检查用户名
        const check = await dbQuery('users', { query: `username=eq.${encodeURIComponent(username)}&select=id` });
        if (check.error) return { success: false, error: '查询失败: ' + check.error.message };
        if (check.data && check.data.length > 0) return { success: false, error: '该用户名已被注册' };

        // 创建用户
        const result = await dbQuery('users', {
            method: 'POST',
            body: { username, email, phone: phone || null, password, balance: 0, role: 'user' },
            prefer: 'return=representation'
        });
        if (result.error) {
            console.error('注册失败:', result.error);
            return { success: false, error: '注册失败：' + result.error.message + '\n(可能是 RLS 策略不允许写入，请检查 SQL 脚本)' };
        }

        const user = Array.isArray(result.data) ? result.data[0] : result.data;
        localStorage.setItem('currentUser', JSON.stringify(user));
        return { success: true, user };
    },

    async login(username, password) {
        const result = await dbQuery('users', {
            query: `username=eq.${encodeURIComponent(username)}&password=eq.${encodeURIComponent(password)}&select=*`
        });
        if (result.error) return { success: false, error: '查询失败: ' + result.error.message };
        if (!result.data || result.data.length === 0) return { success: false, error: '用户名或密码错误' };

        const user = result.data[0];
        localStorage.setItem('currentUser', JSON.stringify(user));
        return { success: true, user };
    },

    async loginAdmin(username, password) {
        const result = await dbQuery('users', {
            query: `username=eq.${encodeURIComponent(username)}&password=eq.${encodeURIComponent(password)}&role=eq.admin&select=*`
        });
        if (result.error) return { success: false, error: '查询失败: ' + result.error.message };
        if (!result.data || result.data.length === 0) return { success: false, error: '管理员账号或密码错误' };

        const admin = result.data[0];
        localStorage.setItem('currentAdmin', JSON.stringify(admin));
        return { success: true, user: admin };
    },

    logout() { localStorage.removeItem('currentUser'); },
    logoutAdmin() { localStorage.removeItem('currentAdmin'); },

    getCurrentUser() {
        try { const u = localStorage.getItem('currentUser'); return u ? JSON.parse(u) : null; }
        catch (e) { return null; }
    },

    getCurrentAdmin() {
        try { const a = localStorage.getItem('currentAdmin'); return a ? JSON.parse(a) : null; }
        catch (e) { return null; }
    },

    async refreshUser() {
        const u = this.getCurrentUser();
        if (!u) return null;
        const r = await dbQuery('users', { query: `id=eq.${u.id}&select=*` });
        if (r.data && r.data[0]) {
            localStorage.setItem('currentUser', JSON.stringify(r.data[0]));
            return r.data[0];
        }
        return u;
    },

    async updateProfile(updates) {
        const u = this.getCurrentUser();
        if (!u) return { success: false, error: '未登录' };
        const r = await dbQuery('users', {
            method: 'PATCH',
            query: `id=eq.${u.id}`,
            body: updates,
            prefer: 'return=representation'
        });
        if (r.error) return { success: false, error: r.error.message };
        const user = Array.isArray(r.data) ? r.data[0] : r.data;
        localStorage.setItem('currentUser', JSON.stringify(user));
        return { success: true, user };
    },

    async updateBalance(delta) {
        const u = this.getCurrentUser();
        if (!u) return null;
        const newBalance = (parseFloat(u.balance) || 0) + delta;
        const r = await dbQuery('users', {
            method: 'PATCH',
            query: `id=eq.${u.id}`,
            body: { balance: newBalance },
            prefer: 'return=representation'
        });
        if (r.data) {
            const user = Array.isArray(r.data) ? r.data[0] : r.data;
            localStorage.setItem('currentUser', JSON.stringify(user));
            return user;
        }
        return null;
    }
};

// =====================================================
// 用户管理 (后台用)
// =====================================================
const Users = {
    async getAll() {
        const r = await dbQuery('users', { query: 'order=created_at.desc&select=*' });
        return r.data || [];
    },

    async getById(id) {
        const r = await dbQuery('users', { query: `id=eq.${id}&select=*` });
        return r.data && r.data[0];
    },

    async update(id, updates) {
        const r = await dbQuery('users', {
            method: 'PATCH',
            query: `id=eq.${id}`,
            body: updates,
            prefer: 'return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    },

    async updateBalance(id, newBalance) {
        return this.update(id, { balance: newBalance });
    },

    async delete(id) {
        const r = await dbQuery('users', { method: 'DELETE', query: `id=eq.${id}` });
        return { success: !r.error, error: r.error };
    }
};

// =====================================================
// 币种管理
// =====================================================
const Products = {
    async getAll() {
        const r = await dbQuery('products', { query: 'order=rank.asc' });
        return r.data || [];
    },

    async getById(id) {
        const r = await dbQuery('products', { query: `id=eq.${id}&select=*` });
        return r.data && r.data[0];
    },

    async upsert(coin) {
        const r = await dbQuery('products', {
            method: 'POST',
            body: coin,
            query: 'on_conflict=symbol',
            prefer: 'resolution=merge-duplicates,return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    },

    async update(id, updates) {
        const r = await dbQuery('products', {
            method: 'PATCH',
            query: `id=eq.${id}`,
            body: { ...updates, updated_at: new Date().toISOString() },
            prefer: 'return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    },

    async delete(id) {
        const r = await dbQuery('products', { method: 'DELETE', query: `id=eq.${id}` });
        return { success: !r.error, error: r.error };
    },

    async count() {
        const r = await dbQuery('products', { query: 'select=id' });
        return r.data ? r.data.length : 0;
    }
};

// =====================================================
// 订单管理
// =====================================================
const Orders = {
    async create(order) {
        const r = await dbQuery('orders', {
            method: 'POST',
            body: order,
            prefer: 'return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    },

    async getByUser(userId) {
        const r = await dbQuery('orders', { query: `user_id=eq.${userId}&order=created_at.desc` });
        return r.data || [];
    },

    async getAll() {
        const r = await dbQuery('orders', { query: 'order=created_at.desc' });
        return r.data || [];
    }
};

// =====================================================
// 充值管理
// =====================================================
const Recharges = {
    async create(recharge) {
        const r = await dbQuery('recharges', {
            method: 'POST',
            body: recharge,
            prefer: 'return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    },

    async getByUser(userId) {
        const r = await dbQuery('recharges', { query: `user_id=eq.${userId}&order=created_at.desc` });
        return r.data || [];
    },

    async getAll() {
        const r = await dbQuery('recharges', { query: 'order=created_at.desc' });
        return r.data || [];
    },

    async update(id, updates) {
        const r = await dbQuery('recharges', {
            method: 'PATCH',
            query: `id=eq.${id}`,
            body: { ...updates, processed_at: new Date().toISOString() },
            prefer: 'return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    }
};

// =====================================================
// 提现管理
// =====================================================
const Withdrawals = {
    async create(withdrawal) {
        const r = await dbQuery('withdrawals', {
            method: 'POST',
            body: withdrawal,
            prefer: 'return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    },

    async getByUser(userId) {
        const r = await dbQuery('withdrawals', { query: `user_id=eq.${userId}&order=created_at.desc` });
        return r.data || [];
    },

    async getAll() {
        const r = await dbQuery('withdrawals', { query: 'order=created_at.desc' });
        return r.data || [];
    },

    async update(id, updates) {
        const r = await dbQuery('withdrawals', {
            method: 'PATCH',
            query: `id=eq.${id}`,
            body: { ...updates, processed_at: new Date().toISOString() },
            prefer: 'return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    }
};

// =====================================================
// 系统设置
// =====================================================
const Settings = {
    async get(key) {
        const r = await dbQuery('settings', { query: `key=eq.${encodeURIComponent(key)}&select=value` });
        return r.data && r.data[0] ? r.data[0].value : null;
    },

    async set(key, value) {
        const r = await dbQuery('settings', {
            method: 'POST',
            body: { key, value, updated_at: new Date().toISOString() },
            query: 'on_conflict=key',
            prefer: 'resolution=merge-duplicates,return=representation'
        });
        return { success: !r.error, data: r.data, error: r.error };
    }
};

// =====================================================
// 初始化 110 个默认币种
// =====================================================
async function initDefaultCoins() {
    const coins = [
        // Major (rank 1-20)
        { rank:1, symbol:'BTC', name:'Bitcoin', icon:'₿', price:67892.45, change_24h:2.34, market_cap:1340000000000, volume_24h:28500000000, category:'major' },
        { rank:2, symbol:'ETH', name:'Ethereum', icon:'Ξ', price:3521.78, change_24h:3.12, market_cap:423000000000, volume_24h:14200000000, category:'major' },
        { rank:3, symbol:'USDT', name:'Tether', icon:'₮', price:1.00, change_24h:0.01, market_cap:118000000000, volume_24h:58000000000, category:'stable' },
        { rank:4, symbol:'BNB', name:'BNB', icon:'🟡', price:612.34, change_24h:1.45, market_cap:91000000000, volume_24h:1800000000, category:'major' },
        { rank:5, symbol:'SOL', name:'Solana', icon:'☀️', price:178.92, change_24h:5.67, market_cap:84000000000, volume_24h:3200000000, category:'major' },
        { rank:6, symbol:'USDC', name:'USD Coin', icon:'🔵', price:1.00, change_24h:0.00, market_cap:35000000000, volume_24h:7500000000, category:'stable' },
        { rank:7, symbol:'XRP', name:'XRP', icon:'✕', price:0.5234, change_24h:-1.23, market_cap:29000000000, volume_24h:1400000000, category:'major' },
        { rank:8, symbol:'DOGE', name:'Dogecoin', icon:'🐕', price:0.1567, change_24h:-2.45, market_cap:23000000000, volume_24h:980000000, category:'meme' },
        { rank:9, symbol:'TON', name:'Toncoin', icon:'💎', price:7.23, change_24h:4.56, market_cap:27000000000, volume_24h:520000000, category:'major' },
        { rank:10, symbol:'ADA', name:'Cardano', icon:'🔷', price:0.4521, change_24h:2.11, market_cap:16000000000, volume_24h:380000000, category:'major' },
        { rank:11, symbol:'SHIB', name:'Shiba Inu', icon:'🐕', price:0.0000234, change_24h:-3.21, market_cap:14000000000, volume_24h:520000000, category:'meme' },
        { rank:12, symbol:'AVAX', name:'Avalanche', icon:'🔺', price:36.78, change_24h:1.89, market_cap:14500000000, volume_24h:420000000, category:'major' },
        { rank:13, symbol:'TRX', name:'TRON', icon:'🔴', price:0.1234, change_24h:0.45, market_cap:10800000000, volume_24h:380000000, category:'major' },
        { rank:14, symbol:'LINK', name:'Chainlink', icon:'🔗', price:14.56, change_24h:3.45, market_cap:8500000000, volume_24h:420000000, category:'defi' },
        { rank:15, symbol:'DOT', name:'Polkadot', icon:'⚫', price:6.78, change_24h:-0.89, market_cap:9500000000, volume_24h:180000000, category:'major' },
        { rank:16, symbol:'MATIC', name:'Polygon', icon:'🟣', price:0.5678, change_24h:2.34, market_cap:5600000000, volume_24h:280000000, category:'layer2' },
        { rank:17, symbol:'BCH', name:'Bitcoin Cash', icon:'💚', price:423.45, change_24h:1.23, market_cap:8400000000, volume_24h:320000000, category:'major' },
        { rank:18, symbol:'NEAR', name:'NEAR Protocol', icon:'🌐', price:5.67, change_24h:4.12, market_cap:6100000000, volume_24h:240000000, category:'major' },
        { rank:19, symbol:'ATOM', name:'Cosmos', icon:'⚛️', price:7.89, change_24h:-1.45, market_cap:3100000000, volume_24h:120000000, category:'major' },
        { rank:20, symbol:'LTC', name:'Litecoin', icon:'Ł', price:78.90, change_24h:0.67, market_cap:5900000000, volume_24h:280000000, category:'major' },
        // DeFi
        { rank:21, symbol:'UNI', name:'Uniswap', icon:'🦄', price:9.23, change_24h:3.21, market_cap:5500000000, volume_24h:180000000, category:'defi' },
        { rank:22, symbol:'AAVE', name:'Aave', icon:'👻', price:112.45, change_24h:2.89, market_cap:1700000000, volume_24h:120000000, category:'defi' },
        { rank:23, symbol:'MKR', name:'Maker', icon:'🏛️', price:2456.78, change_24h:1.45, market_cap:2300000000, volume_24h:80000000, category:'defi' },
        { rank:24, symbol:'CRV', name:'Curve DAO', icon:'🌊', price:0.4567, change_24h:-2.34, market_cap:520000000, volume_24h:45000000, category:'defi' },
        { rank:25, symbol:'SNX', name:'Synthetix', icon:'⚙️', price:2.34, change_24h:4.56, market_cap:760000000, volume_24h:38000000, category:'defi' },
        { rank:26, symbol:'COMP', name:'Compound', icon:'💵', price:52.34, change_24h:1.78, market_cap:420000000, volume_24h:28000000, category:'defi' },
        { rank:27, symbol:'SUSHI', name:'SushiSwap', icon:'🍣', price:0.89, change_24h:-0.45, market_cap:230000000, volume_24h:18000000, category:'defi' },
        { rank:28, symbol:'1INCH', name:'1inch', icon:'📏', price:0.34, change_24h:2.12, market_cap:380000000, volume_24h:22000000, category:'defi' },
        { rank:29, symbol:'LDO', name:'Lido DAO', icon:'🧪', price:1.89, change_24h:3.45, market_cap:1700000000, volume_24h:78000000, category:'defi' },
        { rank:30, symbol:'RPL', name:'Rocket Pool', icon:'🚀', price:18.90, change_24h:1.23, market_cap:380000000, volume_24h:12000000, category:'defi' },
        // Layer 2
        { rank:31, symbol:'OP', name:'Optimism', icon:'🔴', price:1.78, change_24h:2.34, market_cap:1700000000, volume_24h:120000000, category:'layer2' },
        { rank:32, symbol:'ARB', name:'Arbitrum', icon:'🔵', price:0.89, change_24h:1.45, market_cap:3400000000, volume_24h:240000000, category:'layer2' },
        { rank:33, symbol:'IMX', name:'Immutable', icon:'⚡', price:1.56, change_24h:-1.23, market_cap:2300000000, volume_24h:56000000, category:'layer2' },
        { rank:34, symbol:'MNT', name:'Mantle', icon:'🟢', price:0.78, change_24h:3.45, market_cap:2400000000, volume_24h:78000000, category:'layer2' },
        { rank:35, symbol:'STX', name:'Stacks', icon:'🟧', price:1.89, change_24h:2.12, market_cap:2700000000, volume_24h:34000000, category:'layer2' },
        // Meme
        { rank:36, symbol:'PEPE', name:'Pepe', icon:'🐸', price:0.00001234, change_24h:8.90, market_cap:5200000000, volume_24h:1200000000, category:'meme' },
        { rank:37, symbol:'WIF', name:'dogwifhat', icon:'🐕', price:2.34, change_24h:-5.67, market_cap:2300000000, volume_24h:450000000, category:'meme' },
        { rank:38, symbol:'BONK', name:'Bonk', icon:'🐕', price:0.0000234, change_24h:6.78, market_cap:1700000000, volume_24h:280000000, category:'meme' },
        { rank:39, symbol:'FLOKI', name:'Floki', icon:'🐕', price:0.000156, change_24h:-2.34, market_cap:1500000000, volume_24h:120000000, category:'meme' },
        { rank:40, symbol:'MEME', name:'Memecoin', icon:'🎭', price:0.0234, change_24h:4.56, market_cap:230000000, volume_24h:45000000, category:'meme' },
        { rank:41, symbol:'BABYDOGE', name:'Baby Doge', icon:'🐕', price:0.00000123, change_24h:-3.45, market_cap:180000000, volume_24h:18000000, category:'meme' },
        { rank:42, symbol:'SAMO', name:'Samoyed', icon:'🐕', price:0.0123, change_24h:5.67, market_cap:78000000, volume_24h:12000000, category:'meme' },
        { rank:43, symbol:'TURBO', name:'Turbo', icon:'🐢', price:0.00456, change_24h:7.89, market_cap:320000000, volume_24h:38000000, category:'meme' },
        { rank:44, symbol:'LADYS', name:'Milady', icon:'💃', price:0.0000345, change_24h:-4.56, market_cap:34000000, volume_24h:8000000, category:'meme' },
        { rank:45, symbol:'AIDOGE', name:'ArbDoge', icon:'🐕', price:0.0000000123, change_24h:9.12, market_cap:12000000, volume_24h:2000000, category:'meme' },
        // Stable
        { rank:46, symbol:'DAI', name:'Dai', icon:'🟡', price:1.00, change_24h:0.00, market_cap:5300000000, volume_24h:280000000, category:'stable' },
        { rank:47, symbol:'TUSD', name:'TrueUSD', icon:'🟢', price:1.00, change_24h:0.00, market_cap:490000000, volume_24h:78000000, category:'stable' },
        { rank:48, symbol:'BUSD', name:'Binance USD', icon:'🟡', price:1.00, change_24h:0.00, market_cap:710000000, volume_24h:230000000, category:'stable' },
        { rank:49, symbol:'FRAX', name:'Frax', icon:'🔵', price:1.00, change_24h:0.01, market_cap:650000000, volume_24h:34000000, category:'stable' },
        { rank:50, symbol:'USDP', name:'Pax Dollar', icon:'🟢', price:1.00, change_24h:0.00, market_cap:450000000, volume_24h:18000000, category:'stable' },
        // AI
        { rank:51, symbol:'FET', name:'Fetch.ai', icon:'🤖', price:1.23, change_24h:5.67, market_cap:1300000000, volume_24h:180000000, category:'ai' },
        { rank:52, symbol:'RNDR', name:'Render', icon:'🎨', price:7.89, change_24h:3.45, market_cap:3100000000, volume_24h:120000000, category:'ai' },
        { rank:53, symbol:'TAO', name:'Bittensor', icon:'🧠', price:423.45, change_24h:6.78, market_cap:3400000000, volume_24h:78000000, category:'ai' },
        { rank:54, symbol:'AGIX', name:'SingularityNET', icon:'🧬', price:0.5678, change_24h:4.12, market_cap:760000000, volume_24h:56000000, category:'ai' },
        { rank:55, symbol:'OCEAN', name:'Ocean Protocol', icon:'🌊', price:0.6789, change_24h:2.34, market_cap:430000000, volume_24h:23000000, category:'ai' },
        { rank:56, symbol:'AKT', name:'Akash Network', icon:'☁️', price:3.45, change_24h:3.78, market_cap:850000000, volume_24h:12000000, category:'ai' },
        { rank:57, symbol:'GRT', name:'The Graph', icon:'📊', price:0.234, change_24h:1.89, market_cap:2200000000, volume_24h:45000000, category:'ai' },
        { rank:58, symbol:'AIOZ', name:'AIOZ Network', icon:'🌐', price:0.567, change_24h:2.45, market_cap:680000000, volume_24h:18000000, category:'ai' },
        { rank:59, symbol:'NMR', name:'Numeraire', icon:'🔢', price:18.90, change_24h:1.23, market_cap:140000000, volume_24h:8000000, category:'ai' },
        { rank:60, symbol:'CTXC', name:'Cortex', icon:'🧠', price:0.234, change_24h:-0.78, market_cap:78000000, volume_24h:12000000, category:'ai' },
        // Metaverse / GameFi
        { rank:61, symbol:'MANA', name:'Decentraland', icon:'🌍', price:0.4567, change_24h:2.34, market_cap:880000000, volume_24h:34000000, category:'metaverse' },
        { rank:62, symbol:'SAND', name:'The Sandbox', icon:'🏖️', price:0.4234, change_24h:1.89, market_cap:990000000, volume_24h:56000000, category:'metaverse' },
        { rank:63, symbol:'AXS', name:'Axie Infinity', icon:'⚔️', price:6.78, change_24h:3.45, market_cap:980000000, volume_24h:45000000, category:'metaverse' },
        { rank:64, symbol:'APE', name:'ApeCoin', icon:'🐒', price:1.23, change_24h:-1.45, market_cap:920000000, volume_24h:38000000, category:'metaverse' },
        { rank:65, symbol:'GALA', name:'Gala Games', icon:'🎮', price:0.0456, change_24h:4.12, market_cap:1900000000, volume_24h:78000000, category:'metaverse' },
        { rank:66, symbol:'ENJ', name:'Enjin Coin', icon:'💎', price:0.234, change_24h:2.78, market_cap:380000000, volume_24h:18000000, category:'metaverse' },
        { rank:67, symbol:'CHR', name:'Chromia', icon:'🌈', price:0.123, change_24h:1.23, market_cap:110000000, volume_24h:8000000, category:'metaverse' },
        { rank:68, symbol:'FLOW', name:'Flow', icon:'🌊', price:0.678, change_24h:0.45, market_cap:990000000, volume_24h:23000000, category:'metaverse' },
        { rank:69, symbol:'WAXP', name:'WAX', icon:'🟣', price:0.0567, change_24h:-0.89, market_cap:230000000, volume_24h:12000000, category:'metaverse' },
        { rank:70, symbol:'GAME', name:'GAME Credits', icon:'🎯', price:0.0123, change_24h:2.34, market_cap:78000000, volume_24h:5000000, category:'metaverse' },
        // More major
        { rank:71, symbol:'APT', name:'Aptos', icon:'🌀', price:8.90, change_24h:2.45, market_cap:4200000000, volume_24h:120000000, category:'major' },
        { rank:72, symbol:'SUI', name:'Sui', icon:'💧', price:1.23, change_24h:3.78, market_cap:3100000000, volume_24h:230000000, category:'major' },
        { rank:73, symbol:'SEI', name:'Sei', icon:'🌊', price:0.567, change_24h:4.56, market_cap:2300000000, volume_24h:180000000, category:'major' },
        { rank:74, symbol:'INJ', name:'Injective', icon:'💉', price:23.45, change_24h:5.67, market_cap:2300000000, volume_24h:180000000, category:'major' },
        { rank:75, symbol:'TIA', name:'Celestia', icon:'🛸', price:5.67, change_24h:2.34, market_cap:1100000000, volume_24h:78000000, category:'major' },
        { rank:76, symbol:'KAS', name:'Kaspa', icon:'💚', price:0.123, change_24h:3.45, market_cap:2700000000, volume_24h:78000000, category:'major' },
        { rank:77, symbol:'FIL', name:'Filecoin', icon:'📁', price:4.56, change_24h:1.89, market_cap:2600000000, volume_24h:120000000, category:'major' },
        { rank:78, symbol:'ICP', name:'Internet Computer', icon:'♾️', price:11.23, change_24h:2.12, market_cap:5200000000, volume_24h:56000000, category:'major' },
        { rank:79, symbol:'HBAR', name:'Hedera', icon:'⚡', price:0.0789, change_24h:1.23, market_cap:2700000000, volume_24h:34000000, category:'major' },
        { rank:80, symbol:'VET', name:'VeChain', icon:'🚚', price:0.0234, change_24h:0.89, market_cap:1700000000, volume_24h:23000000, category:'major' },
        { rank:81, symbol:'ALGO', name:'Algorand', icon:'⚫', price:0.1567, change_24h:1.45, market_cap:1300000000, volume_24h:28000000, category:'major' },
        { rank:82, symbol:'FTM', name:'Fantom', icon:'👻', price:0.567, change_24h:2.89, market_cap:1600000000, volume_24h:230000000, category:'major' },
        { rank:83, symbol:'THETA', name:'Theta', icon:'🎬', price:1.23, change_24h:-0.78, market_cap:1230000000, volume_24h:18000000, category:'major' },
        { rank:84, symbol:'EOS', name:'EOS', icon:'🔵', price:0.678, change_24h:1.12, market_cap:780000000, volume_24h:56000000, category:'major' },
        { rank:85, symbol:'XTZ', name:'Tezos', icon:'🔷', price:0.89, change_24h:1.45, market_cap:880000000, volume_24h:23000000, category:'major' },
        { rank:86, symbol:'EGLD', name:'MultiversX', icon:'🌟', price:38.90, change_24h:2.34, market_cap:1100000000, volume_24h:23000000, category:'major' },
        { rank:87, symbol:'KSM', name:'Kusama', icon:'💠', price:28.90, change_24h:1.78, market_cap:520000000, volume_24h:18000000, category:'major' },
        { rank:88, symbol:'WAVES', name:'Waves', icon:'🌊', price:2.34, change_24h:-0.45, market_cap:240000000, volume_24h:23000000, category:'major' },
        { rank:89, symbol:'ZEC', name:'Zcash', icon:'🛡️', price:28.90, change_24h:2.12, market_cap:460000000, volume_24h:28000000, category:'major' },
        { rank:90, symbol:'DASH', name:'Dash', icon:'💨', price:28.90, change_24h:1.23, market_cap:340000000, volume_24h:18000000, category:'major' },
        { rank:91, symbol:'NEO', name:'Neo', icon:'🟢', price:12.34, change_24h:1.89, market_cap:880000000, volume_24h:23000000, category:'major' },
        { rank:92, symbol:'IOTA', name:'IOTA', icon:'🌐', price:0.234, change_24h:2.45, market_cap:660000000, volume_24h:18000000, category:'major' },
        { rank:93, symbol:'QTUM', name:'Qtum', icon:'Ⓠ', price:3.45, change_24h:1.23, market_cap:380000000, volume_24h:23000000, category:'major' },
        { rank:94, symbol:'OMG', name:'OMG Network', icon:'🟣', price:0.678, change_24h:1.45, market_cap:95000000, volume_24h:12000000, category:'major' },
        { rank:95, symbol:'ZRX', name:'0x Protocol', icon:'Ⓩ', price:0.345, change_24h:2.34, market_cap:300000000, volume_24h:18000000, category:'defi' },
        { rank:96, symbol:'BAT', name:'Basic Attention', icon:'🦁', price:0.234, change_24h:1.67, market_cap:340000000, volume_24h:18000000, category:'defi' },
        { rank:97, symbol:'ANKR', name:'Ankr', icon:'🔗', price:0.0456, change_24h:1.89, market_cap:450000000, volume_24h:23000000, category:'defi' },
        { rank:98, symbol:'YFI', name:'Yearn.finance', icon:'💎', price:7890.12, change_24h:2.45, market_cap:280000000, volume_24h:18000000, category:'defi' },
        { rank:99, symbol:'BAL', name:'Balancer', icon:'⚖️', price:3.45, change_24h:1.78, market_cap:200000000, volume_24h:12000000, category:'defi' },
        { rank:100, symbol:'REN', name:'Ren Protocol', icon:'🔄', price:0.0567, change_24h:-1.23, market_cap:56000000, volume_24h:8000000, category:'defi' },
        { rank:101, symbol:'HOT', name:'Holo', icon:'🔥', price:0.00189, change_24h:2.34, market_cap:330000000, volume_24h:12000000, category:'major' },
        { rank:102, symbol:'CHZ', name:'Chiliz', icon:'⚽', price:0.089, change_24h:1.45, market_cap:880000000, volume_24h:23000000, category:'major' },
        { rank:103, symbol:'CELO', name:'Celo', icon:'🌱', price:0.567, change_24h:3.45, market_cap:330000000, volume_24h:18000000, category:'major' },
        { rank:105, symbol:'KAVA', name:'Kava', icon:'⚡', price:0.456, change_24h:1.89, market_cap:490000000, volume_24h:23000000, category:'defi' },
        { rank:106, symbol:'ROSE', name:'Oasis Network', icon:'🌹', price:0.089, change_24h:2.34, market_cap:580000000, volume_24h:23000000, category:'major' },
        { rank:107, symbol:'SYS', name:'Syscoin', icon:'🔷', price:0.156, change_24h:1.23, market_cap:110000000, volume_24h:8000000, category:'major' },
        { rank:108, symbol:'RVN', name:'Ravencoin', icon:'🐦', price:0.0234, change_24h:-0.78, market_cap:180000000, volume_24h:12000000, category:'major' },
        { rank:109, symbol:'DGB', name:'DigiByte', icon:'🟢', price:0.0123, change_24h:1.45, market_cap:210000000, volume_24h:8000000, category:'major' },
        { rank:110, symbol:'BTG', name:'Bitcoin Gold', icon:'🟡', price:23.45, change_24h:2.12, market_cap:420000000, volume_24h:12000000, category:'major' }
    ];

    const now = new Date().toISOString();
    let inserted = 0;
    try {
        // 分批插入避免请求过大（每批 30 条）
        const batchSize = 30;
        for (let i = 0; i < coins.length; i += batchSize) {
            const batch = coins.slice(i, i + batchSize);
            const result = await dbQuery('products', {
                method: 'POST',
                body: batch.map(c => ({ ...c, updated_at: now })),
                // on_conflict=symbol：靠 symbol 唯一约束去重，已存在就跳过
                prefer: 'resolution=ignore-duplicates,on_conflict=symbol,return=representation'
            });
            if (result.error) {
                throw new Error(`第 ${i + 1}-${i + batch.length} 条失败: ` + result.error.message);
            }
            // return=representation 会返回写入的记录，可以拿到实际写入条数
            if (Array.isArray(result.data)) {
                inserted += result.data.length;
            } else {
                inserted += batch.length; // 兜底
            }
        }
        if (typeof showToast === 'function') {
            showToast(`成功初始化 ${inserted} 个币种`, 'success');
        }
        return inserted;
    } catch (e) {
        console.error('initDefaultCoins 失败:', e);
        if (typeof showToast === 'function') {
            showToast('币种初始化失败: ' + e.message, 'error');
        }
        return 0;
    }
}

// =====================================================
// 暴露到全局
// =====================================================
window.SupabaseClient = { dbQuery, Auth, Products, Orders, Recharges, Withdrawals, Settings, initDefaultCoins };
window.Auth = Auth;
window.Users = Users;
window.Products = Products;
window.Orders = Orders;
window.Recharges = Recharges;
window.Withdrawals = Withdrawals;
window.Settings = Settings;
window.initDefaultCoins = initDefaultCoins;
window.formatMoney = formatMoney;
window.formatBigNumber = formatBigNumber;
window.generateKLineData = generateKLineData;
window.escapeHtml = escapeHtml;
window.formatDate = formatDate;
window.fileToBase64 = fileToBase64;
window.showToast = showToast;
