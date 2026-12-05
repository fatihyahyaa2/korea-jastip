import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabaseClient';
import './Admin.css';

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Dikonfirmasi' },
  { value: 'paid', label: 'Sudah Dibayar' },
  { value: 'purchased', label: 'Sudah Dibeli' },
  { value: 'shipped', label: 'Dikirim' },
  { value: 'completed', label: 'Selesai' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

function formatPrice(price) {
  return new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency: 'KRW',
    maximumFractionDigits: 0,
  }).format(Number(price || 0));
}

function formatDate(date) {
  if (!date) return '-';
  return new Date(date).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function getDateValue(date) {
  if (!date) return '';
  const value = new Date(date);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getStatusLabel(status) {
  return STATUS_OPTIONS.find((item) => item.value === status)?.label || status || '-';
}

function getWhatsAppUrl(order) {
  const phone = String(order.whatsapp || '').replace(/\D/g, '');
  const message = `Halo ${order.customer_name || ''}, saya admin Korea Jastip. Saya ingin mengonfirmasi pesanan ${order.id}.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

function Admin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState(null);

  const [orders, setOrders] = useState([]);
  const [customRequests, setCustomRequests] = useState([]);
  const [customQuoteForms, setCustomQuoteForms] = useState({});
  const [savingCustomQuote, setSavingCustomQuote] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState({});
  const [adminNotes, setAdminNotes] = useState({});

  const [loading, setLoading] = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savingOrder, setSavingOrder] = useState(null);
  const [savingNoteOrder, setSavingNoteOrder] = useState(null);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Pencarian dan filter pesanan
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const fetchOrders = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setRefreshing(true);
    setError('');
    setSuccess('');

    try {
      const { data: orderData, error: orderError } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });

      if (orderError) throw orderError;

      const orderIds = (orderData || []).map((order) => order.id);
      let items = [];

      if (orderIds.length > 0) {
        const { data: itemData, error: itemError } = await supabase
          .from('order_items')
          .select('*')
          .in('order_id', orderIds);

        if (itemError) throw itemError;
        items = itemData || [];
      }

      const { data: customData, error: customError } = await supabase
        .from('custom_product_requests')
        .select('*')
        .order('created_at', { ascending: false });
      if (customError) throw customError;

      const completeOrders = (orderData || []).map((order) => ({
        ...order,
        items: items.filter((item) => item.order_id === order.id),
      }));

      setCustomRequests(customData || []);
      setCustomQuoteForms(Object.fromEntries((customData || []).map((item) => [item.id, {
        final_price_krw: item.final_price_krw ?? '',
        shipping_fee_krw: item.shipping_fee_krw ?? 0,
        admin_quote_note: item.admin_quote_note || '',
      }])));
      setOrders(completeOrders);
      setSelectedStatus(
        Object.fromEntries(completeOrders.map((order) => [order.id, order.status || 'pending']))
      );
      setAdminNotes(
        Object.fromEntries(completeOrders.map((order) => [order.id, order.admin_notes || '']))
      );
    } catch (err) {
      setError(`Gagal mengambil pesanan: ${err.message}`);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, []);

  const verifyAdmin = useCallback(async (currentUser) => {
    setError('');

    const { data, error: adminError } = await supabase
      .from('admin_users')
      .select('user_id')
      .eq('user_id', currentUser.id)
      .maybeSingle();

    if (adminError) {
      setUser(null);
      setError(`Gagal memeriksa akses admin: ${adminError.message}`);
      setLoading(false);
      return false;
    }

    if (!data) {
      await supabase.auth.signOut();
      setUser(null);
      setError('Akun ini tidak memiliki akses admin.');
      setLoading(false);
      return false;
    }

    setUser(currentUser);
    await fetchOrders({ showLoading: false });
    return true;
  }, [fetchOrders]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      const { data, error: sessionError } = await supabase.auth.getSession();

      if (!active) return;

      if (sessionError) {
        setError(sessionError.message);
        setLoading(false);
        return;
      }

      if (data.session?.user) {
        await verifyAdmin(data.session.user);
      } else {
        setLoading(false);
      }
    }

    initialize();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === 'SIGNED_OUT' || !session) {
        setUser(null);
        setOrders([]);
        setSelectedStatus({});
        setAdminNotes({});
        setLoading(false);
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [verifyAdmin]);

  async function handleLogin(event) {
    event.preventDefault();
    setLoginLoading(true);
    setError('');
    setSuccess('');

    try {
      const { data, error: loginError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (loginError) throw loginError;
      await verifyAdmin(data.user);
    } catch (err) {
      setError(`Login gagal: ${err.message}`);
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    setError('');
    const { error: logoutError } = await supabase.auth.signOut();

    if (logoutError) {
      setError(`Gagal logout: ${logoutError.message}`);
      return;
    }

    setUser(null);
    setOrders([]);
    setSelectedStatus({});
    setAdminNotes({});
    setSuccess('');
  }

  function handleStatusChange(orderId, newStatus) {
    setSelectedStatus((previous) => ({ ...previous, [orderId]: newStatus }));
    setError('');
    setSuccess('');
  }

  async function updateOrderStatus(order) {
    const newStatus = selectedStatus[order.id];

    if (!newStatus || newStatus === order.status) {
      setError('Pilih status baru sebelum menyimpan.');
      return;
    }

    if (!STATUS_OPTIONS.some((item) => item.value === newStatus)) {
      setError('Status yang dipilih tidak valid.');
      return;
    }

    setSavingOrder(order.id);
    setError('');
    setSuccess('');

    try {
      const { data, error: updateError } = await supabase
        .from('orders')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', order.id)
        .select('id, status')
        .maybeSingle();

      if (updateError) throw updateError;
      if (!data) {
        throw new Error('Tidak ada data yang diperbarui. Periksa kebijakan UPDATE dan SELECT RLS tabel orders.');
      }

      setOrders((previous) =>
        previous.map((item) => item.id === order.id ? { ...item, status: data.status } : item)
      );
      setSelectedStatus((previous) => ({ ...previous, [order.id]: data.status }));
      setSuccess(`Status pesanan berhasil diubah menjadi ${getStatusLabel(data.status)}.`);
    } catch (err) {
      setError(`Gagal memperbarui status: ${err.message}`);
    } finally {
      setSavingOrder(null);
    }
  }

  function handleAdminNoteChange(orderId, value) {
    setAdminNotes((previous) => ({ ...previous, [orderId]: value }));
    setError('');
    setSuccess('');
  }

  async function saveAdminNote(order) {
    setSavingNoteOrder(order.id);
    setError('');
    setSuccess('');

    try {
      const note = (adminNotes[order.id] || '').trim();

      const { data, error: noteError } = await supabase
        .from('orders')
        .update({ admin_notes: note || null })
        .eq('id', order.id)
        .select('id, admin_notes')
        .maybeSingle();

      if (noteError) throw noteError;
      if (!data) {
        throw new Error('Tidak ada data yang diperbarui. Periksa kebijakan UPDATE dan SELECT RLS tabel orders.');
      }

      setOrders((previous) =>
        previous.map((item) =>
          item.id === order.id ? { ...item, admin_notes: data.admin_notes } : item
        )
      );
      setAdminNotes((previous) => ({ ...previous, [order.id]: data.admin_notes || '' }));
      setSuccess('Catatan internal berhasil disimpan.');
    } catch (err) {
      setError(`Gagal menyimpan catatan: ${err.message}`);
    } finally {
      setSavingNoteOrder(null);
    }
  }

  function handleCustomQuoteChange(requestId, field, value) {
    setCustomQuoteForms((previous) => ({
      ...previous,
      [requestId]: { ...(previous[requestId] || {}), [field]: value },
    }));
  }

  async function saveCustomQuote(request) {
    const form = customQuoteForms[request.id] || {};
    const finalPrice = Number(form.final_price_krw);
    const shippingFee = Number(form.shipping_fee_krw || 0);

    if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
      setError('Masukkan harga final produk yang valid dan lebih dari 0.');
      return;
    }
    if (!Number.isFinite(shippingFee) || shippingFee < 0) {
      setError('Ongkir harus berupa angka 0 atau lebih.');
      return;
    }

    setSavingCustomQuote(request.id);
    setError('');
    setSuccess('');
    try {
      const payload = {
        final_price_krw: Math.round(finalPrice),
        shipping_fee_krw: Math.round(shippingFee),
        admin_quote_note: (form.admin_quote_note || '').trim() || null,
        updated_at: new Date().toISOString(),
      };
      const { data, error: quoteError } = await supabase
        .from('custom_product_requests')
        .update(payload)
        .eq('id', request.id)
        .select('*')
        .maybeSingle();
      if (quoteError) throw quoteError;
      if (!data) throw new Error('Harga tidak tersimpan. Periksa kebijakan UPDATE tabel custom_product_requests.');

      setCustomRequests((previous) => previous.map((item) => item.id === request.id ? data : item));
      setSuccess('Harga final dan ongkir berhasil disimpan. Anda dapat mengirim rinciannya melalui WhatsApp.');
    } catch (err) {
      setError(`Gagal menyimpan harga: ${err.message}`);
    } finally {
      setSavingCustomQuote(null);
    }
  }

  function getCustomQuoteWhatsAppUrl(request) {
    const phone = String(request.whatsapp || '').replace(/\D/g, '');
    const total = Number(request.final_price_krw || 0) + Number(request.shipping_fee_krw || 0);
    const message = [
      `Halo ${request.customer_name || ''}, saya admin Korea Jastip.`,
      `Terkait permintaan produk: ${request.product_name}.`,
      `Harga final produk: ${formatPrice(request.final_price_krw)}.`,
      `Ongkir: ${formatPrice(request.shipping_fee_krw)}.`,
      `Total pembayaran: ${formatPrice(total)}.`,
      request.admin_quote_note ? `Catatan: ${request.admin_quote_note}.` : '',
      'Apakah Anda setuju untuk melanjutkan pesanan ini?'
    ].filter(Boolean).join('\n');
    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  }

  async function updateCustomRequestStatus(requestId, status) {
    setError('');
    setSuccess('');
    const { data, error: updateError } = await supabase
      .from('custom_product_requests')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', requestId)
      .select('id, status')
      .maybeSingle();
    if (updateError) {
      setError(`Gagal memperbarui status permintaan: ${updateError.message}`);
      return;
    }
    if (!data) {
      setError('Status tidak berubah. Periksa kebijakan akses tabel custom_product_requests.');
      return;
    }
    setCustomRequests((previous) => previous.map((item) => item.id === requestId ? { ...item, status: data.status } : item));
    setSuccess('Status permintaan produk custom berhasil diperbarui.');
  }

  const filteredOrders = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();

    return orders.filter((order) => {
      const matchesSearch =
        !keyword ||
        (order.customer_name || '').toLowerCase().includes(keyword) ||
        (order.id || '').toLowerCase().includes(keyword) ||
        (order.whatsapp || '').toLowerCase().includes(keyword) ||
        (order.customer_email || '').toLowerCase().includes(keyword);

      const matchesStatus = filterStatus === 'all' || order.status === filterStatus;
      const orderDate = getDateValue(order.created_at);
      const matchesFrom = !dateFrom || orderDate >= dateFrom;
      const matchesTo = !dateTo || orderDate <= dateTo;

      return matchesSearch && matchesStatus && matchesFrom && matchesTo;
    });
  }, [orders, searchTerm, filterStatus, dateFrom, dateTo]);

  const pendingCount = orders.filter((order) => order.status === 'pending').length;
  const confirmedCount = orders.filter((order) => order.status === 'confirmed').length;
  const completedCount = orders.filter((order) => order.status === 'completed').length;

  function resetFilters() {
    setSearchTerm('');
    setFilterStatus('all');
    setDateFrom('');
    setDateTo('');
  }

  if (loading) {
    return (
      <div className="admin-page admin-loading">
        <div className="admin-spinner" />
        <p>Memeriksa akses admin...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="admin-page admin-login-page">
        <form className="admin-login-card" onSubmit={handleLogin}>
          <div className="admin-brand-mark">KJ</div>
          <p className="admin-eyebrow">KOREA JASTIP</p>
          <h1>Admin Login</h1>
          <p className="admin-muted">Silakan login untuk mengelola pesanan.</p>

          {error && <div className="admin-alert admin-alert-error" role="alert">{error}</div>}

          <label htmlFor="admin-email">Email</label>
          <input
            id="admin-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="admin@email.com"
            required
          />

          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Masukkan password"
            required
          />

          <button className="admin-button admin-button-primary admin-login-submit" type="submit" disabled={loginLoading}>
            {loginLoading ? 'Memeriksa...' : 'Login'}
          </button>
          <a className="admin-back-link" href="/">Kembali ke halaman utama</a>
        </form>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-brand">
            <div className="admin-brand-mark">KJ</div>
            <div>
              <p className="admin-eyebrow">KOREA JASTIP</p>
              <h1>Dashboard Admin</h1>
              <span>{user.email}</span>
            </div>
          </div>
          <button className="admin-button admin-button-outline" onClick={handleLogout} type="button">
            Logout
          </button>
        </div>
      </header>

      <main className="admin-main">
        <section className="admin-section-heading">
          <div>
            <p className="admin-eyebrow">OVERVIEW</p>
            <h2>Ringkasan Pesanan</h2>
          </div>
          <button
            className="admin-button admin-button-outline"
            onClick={() => fetchOrders()}
            type="button"
            disabled={refreshing}
          >
            {refreshing ? 'Memuat...' : '↻ Refresh'}
          </button>
        </section>

        <section className="admin-stats" aria-label="Statistik pesanan">
          <article className="admin-stat-card">
            <span>Total Pesanan</span>
            <strong>{orders.length}</strong>
          </article>
          <article className="admin-stat-card">
            <span>Pending</span>
            <strong>{pendingCount}</strong>
          </article>
          <article className="admin-stat-card">
            <span>Dikonfirmasi</span>
            <strong>{confirmedCount}</strong>
          </article>
          <article className="admin-stat-card">
            <span>Selesai</span>
            <strong>{completedCount}</strong>
          </article>
        </section>

        <section className="admin-panel admin-filter-panel">
          <div className="admin-panel-heading">
            <div>
              <p className="admin-eyebrow">PENCARIAN</p>
              <h2>Cari dan Filter Pesanan</h2>
            </div>
            <button className="admin-text-button" type="button" onClick={resetFilters}>Reset filter</button>
          </div>

          <div className="admin-filter-grid">
            <div className="admin-field admin-field-search">
              <label htmlFor="order-search">Cari pelanggan atau nomor pesanan</label>
              <input
                id="order-search"
                type="search"
                placeholder="Nama, ID pesanan, WhatsApp, atau email..."
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
              />
            </div>

            <div className="admin-field">
              <label htmlFor="status-filter">Status</label>
              <select id="status-filter" value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
                <option value="all">Semua status</option>
                {STATUS_OPTIONS.map((status) => (
                  <option key={status.value} value={status.value}>{status.label}</option>
                ))}
              </select>
            </div>

            <div className="admin-field">
              <label htmlFor="date-from">Dari tanggal</label>
              <input id="date-from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} />
            </div>

            <div className="admin-field">
              <label htmlFor="date-to">Sampai tanggal</label>
              <input id="date-to" type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} />
            </div>
          </div>

          <p className="admin-result-count">
            Menampilkan <strong>{filteredOrders.length}</strong> dari <strong>{orders.length}</strong> pesanan
          </p>
        </section>

        {error && <div className="admin-alert admin-alert-error" role="alert">{error}</div>}
        {success && <div className="admin-alert admin-alert-success" role="status">{success}</div>}

        <section className="admin-orders-section">
          <div className="admin-panel-heading admin-orders-heading">
            <div>
              <p className="admin-eyebrow">CUSTOM PRODUCT REQUESTS</p>
              <h2>Permintaan Produk Custom</h2>
            </div>
            <span className="admin-order-total">{customRequests.length} permintaan</span>
          </div>
          {customRequests.length === 0 ? (
            <div className="admin-empty-state"><h3>Belum ada permintaan produk custom</h3><p>Permintaan dari pelanggan akan muncul di sini.</p></div>
          ) : (
            <div className="admin-order-list">
              {customRequests.map((request) => (
                <article className="admin-order-card" key={request.id}>
                  <div className="admin-order-card-header">
                    <div><h3>{request.product_name}</h3><span className="admin-order-date">{formatDate(request.created_at)} · {request.customer_name}</span></div>
                    <span className={`admin-status-badge status-${request.status || 'pending'}`}>{getStatusLabel(request.status)}</span>
                  </div>
                  <div className="admin-custom-request-body">
                    {request.image_url && <a href={request.image_url} target="_blank" rel="noreferrer"><img className="admin-custom-product-image" src={request.image_url} alt={request.product_name} /></a>}
                    <div className="admin-custom-request-details">
                      <p><strong>Estimasi harga pelanggan:</strong> {formatPrice(request.estimated_price_krw)}</p>
                      <div className="admin-custom-quote">
                        <h4>Penawaran harga dari admin</h4>
                        <div className="admin-custom-quote-grid">
                          <label>Harga final produk (KRW)
                            <input type="number" min="1" step="1" value={customQuoteForms[request.id]?.final_price_krw ?? ''} onChange={(event) => handleCustomQuoteChange(request.id, 'final_price_krw', event.target.value)} placeholder="Contoh: 35000" />
                          </label>
                          <label>Ongkir (KRW)
                            <input type="number" min="0" step="1" value={customQuoteForms[request.id]?.shipping_fee_krw ?? 0} onChange={(event) => handleCustomQuoteChange(request.id, 'shipping_fee_krw', event.target.value)} placeholder="0" />
                          </label>
                        </div>
                        <label className="admin-custom-quote-note">Catatan untuk pelanggan (opsional)
                          <textarea rows="2" value={customQuoteForms[request.id]?.admin_quote_note ?? ''} onChange={(event) => handleCustomQuoteChange(request.id, 'admin_quote_note', event.target.value)} placeholder="Contoh: Harga dapat berubah mengikuti stok toko." />
                        </label>
                        <button type="button" className="admin-primary-button" onClick={() => saveCustomQuote(request)} disabled={savingCustomQuote === request.id}>
                          {savingCustomQuote === request.id ? 'Menyimpan...' : 'Simpan harga final'}
                        </button>
                        {request.final_price_krw != null && (
                          <div className="admin-custom-quote-summary">
                            <p><strong>Harga final:</strong> {formatPrice(request.final_price_krw)}</p>
                            <p><strong>Ongkir:</strong> {formatPrice(request.shipping_fee_krw || 0)}</p>
                            <p><strong>Total pembayaran:</strong> {formatPrice(Number(request.final_price_krw) + Number(request.shipping_fee_krw || 0))}</p>
                            <a className="admin-whatsapp-button" href={getCustomQuoteWhatsAppUrl(request)} target="_blank" rel="noreferrer">Kirim penawaran via WhatsApp</a>
                          </div>
                        )}
                      </div>
                      <p><strong>WhatsApp:</strong> {request.whatsapp || '-'}</p>
                      <p><strong>Email:</strong> {request.customer_email || '-'}</p>
                      <p><strong>Tujuan:</strong> {[request.destination_city, request.destination_country].filter(Boolean).join(', ') || '-'}</p>
                      {request.notes && <p><strong>Catatan:</strong> {request.notes}</p>}
                      <p className="admin-custom-request-id"><strong>ID:</strong> {request.id}</p>
                      <label className="admin-custom-status-label">Status permintaan
                        <select value={request.status || 'pending'} onChange={(event) => updateCustomRequestStatus(request.id, event.target.value)}>
                          {STATUS_OPTIONS.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
                        </select>
                      </label>
                      {request.whatsapp && <a className="admin-whatsapp-button" href={`https://wa.me/${String(request.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(`Halo ${request.customer_name}, saya admin Korea Jastip terkait permintaan produk ${request.product_name}.`)}`} target="_blank" rel="noreferrer">Hubungi pelanggan via WhatsApp</a>}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="admin-orders-section">
          <div className="admin-panel-heading admin-orders-heading">
            <div>
              <p className="admin-eyebrow">ORDER MANAGEMENT</p>
              <h2>Daftar Pesanan</h2>
            </div>
            <span className="admin-order-total">{filteredOrders.length} pesanan</span>
          </div>

          {orders.length === 0 ? (
            <div className="admin-empty-state">
              <h3>Belum ada pesanan</h3>
              <p>Pesanan pelanggan akan muncul di halaman ini.</p>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="admin-empty-state">
              <h3>Pesanan tidak ditemukan</h3>
              <p>Coba ubah kata kunci atau filter yang digunakan.</p>
            </div>
          ) : (
            <div className="admin-order-list">
              {filteredOrders.map((order) => (
                <article className="admin-order-card" key={order.id}>
                  <div className="admin-order-card-header">
                    <div>
                      <h3>{order.customer_name || 'Pelanggan'}</h3>
                      <span className="admin-order-date">{formatDate(order.created_at)}</span>
                    </div>
                    <span className={`admin-status-badge status-${order.status || 'pending'}`}>
                      {getStatusLabel(order.status)}
                    </span>
                  </div>

                  <div className="admin-order-meta">
                    <div className="admin-meta-item admin-meta-id">
                      <span>Nomor pesanan</span>
                      <strong>{order.id}</strong>
                    </div>
                    <div className="admin-meta-item">
                      <span>WhatsApp</span>
                      <strong>{order.whatsapp || '-'}</strong>
                    </div>
                    <div className="admin-meta-item">
                      <span>Email</span>
                      <strong>{order.customer_email || '-'}</strong>
                    </div>
                    <div className="admin-meta-item">
                      <span>Jenis layanan</span>
                      <strong>{order.service_type || '-'}</strong>
                    </div>
                    <div className="admin-meta-item">
                      <span>Negara tujuan</span>
                      <strong>{order.destination_country || '-'}</strong>
                    </div>
                    <div className="admin-meta-item">
                      <span>Kota tujuan</span>
                      <strong>{order.destination_city || '-'}</strong>
                    </div>
                    <div className="admin-meta-item admin-meta-wide">
                      <span>Alamat tujuan</span>
                      <strong>{order.destination_address || '-'}</strong>
                    </div>
                  </div>

                  <div className="admin-order-content">
                    <section className="admin-subsection">
                      <h4>Detail Produk</h4>
                      {order.items?.length ? (
                        <div className="admin-item-list">
                          {order.items.map((item) => (
                            <div className="admin-product-item" key={item.id}>
                              <div className="admin-product-info">
                                <strong>{item.product_name || 'Produk'}</strong>
                                <span>Jumlah: {item.quantity ?? '-'}</span>
                                <span>Harga satuan: {formatPrice(item.unit_price_krw)}</span>
                              </div>
                              {item.product_url && (
                                <a href={item.product_url} target="_blank" rel="noreferrer" className="admin-product-link">
                                  Lihat produk ↗
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="admin-muted">Tidak ada detail produk pada pesanan ini.</p>
                      )}
                    </section>

                    {order.notes && (
                      <section className="admin-customer-note">
                        <h4>Catatan Pelanggan</h4>
                        <p>{order.notes}</p>
                      </section>
                    )}

                    <section className="admin-subsection admin-note-section">
                      <h4>Catatan Internal Admin</h4>
                      <textarea
                        rows="3"
                        value={adminNotes[order.id] || ''}
                        onChange={(event) => handleAdminNoteChange(order.id, event.target.value)}
                        placeholder="Catatan ini hanya untuk pengelolaan internal admin..."
                        disabled={savingNoteOrder === order.id}
                      />
                      <div className="admin-control-actions">
                        <button
                          className="admin-button admin-button-primary"
                          type="button"
                          onClick={() => saveAdminNote(order)}
                          disabled={savingNoteOrder === order.id}
                        >
                          {savingNoteOrder === order.id ? 'Menyimpan...' : 'Simpan Catatan'}
                        </button>
                      </div>
                    </section>

                    <section className="admin-subsection admin-status-section">
                      <h4>Pengelolaan Status</h4>
                      <div className="admin-status-row">
                        <select
                          aria-label={`Status pesanan ${order.id}`}
                          value={selectedStatus[order.id] || order.status || 'pending'}
                          onChange={(event) => handleStatusChange(order.id, event.target.value)}
                          disabled={savingOrder === order.id}
                        >
                          {STATUS_OPTIONS.map((status) => (
                            <option key={status.value} value={status.value}>{status.label}</option>
                          ))}
                        </select>
                        <button
                          className="admin-button admin-button-primary"
                          type="button"
                          onClick={() => updateOrderStatus(order)}
                          disabled={savingOrder === order.id || selectedStatus[order.id] === order.status}
                        >
                          {savingOrder === order.id ? 'Menyimpan...' : 'Simpan Status'}
                        </button>
                      </div>
                    </section>
                  </div>

                  {order.whatsapp && (
                    <a className="admin-whatsapp-button" href={getWhatsAppUrl(order)} target="_blank" rel="noreferrer">
                      Hubungi pelanggan via WhatsApp
                    </a>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="admin-footer">KOREA JASTIP · Admin Dashboard</footer>
    </div>
  );
}

export default Admin;
