import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';
import './App.css';
import Admin from './Admin';

function App() {
  if (window.location.search.includes('admin')) {
    return <Admin />;
  }
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [error, setError] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [orderId, setOrderId] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');

  const [customer, setCustomer] = useState({
    customer_name: '',
    whatsapp: '',
    customer_email: '',
    destination_country: 'Indonesia',
    destination_city: '',
    destination_address: '',
    notes: '',
  });

  useEffect(() => {
    async function fetchProducts() {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) {
        setError(error.message);
      } else {
        setProducts(data || []);
      }

      setLoading(false);
    }

    fetchProducts();
  }, []);

  const categories = [
    'Semua',
    ...new Set(products.map((p) => p.category).filter(Boolean)),
  ];

  const filteredProducts =
    selectedCategory === 'Semua'
      ? products
      : products.filter((p) => p.category === selectedCategory);

  const formatPrice = (price) =>
    new Intl.NumberFormat('ko-KR', {
      style: 'currency',
      currency: 'KRW',
      maximumFractionDigits: 0,
    }).format(price);

  function addToCart(product) {
    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.id === product.id);

      if (existing) {
        return currentCart.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [...currentCart, { ...product, quantity: 1 }];
    });
  }

  function changeQuantity(productId, amount) {
    setCart((currentCart) =>
      currentCart
        .map((item) =>
          item.id === productId
            ? { ...item, quantity: item.quantity + amount }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  function removeFromCart(productId) {
    setCart((currentCart) =>
      currentCart.filter((item) => item.id !== productId)
    );
  }

  function handleCustomerChange(event) {
    const { name, value } = event.target;

    setCustomer((current) => ({
      ...current,
      [name]: value,
    }));
  }

  const totalItems = cart.reduce((total, item) => total + item.quantity, 0);

  const totalPrice = cart.reduce(
    (total, item) => total + Number(item.price_krw) * item.quantity,
    0
  );

  async function handleCheckout(event) {
    event.preventDefault();

    setCheckoutError('');
    setOrderId('');

    if (cart.length === 0) {
      setCheckoutError('Keranjang masih kosong.');
      return;
    }

    setCheckoutLoading(true);

    try {
      const items = cart.map((item) => ({
        product_id: item.id,
        quantity: item.quantity,
      }));

      const { data, error } = await supabase.rpc('create_jastip_order', {
        p_customer: customer,
        p_items: items,
      });

      if (error) throw error;

      if (!data) {
        throw new Error('Nomor pesanan tidak diterima.');
      }

      setOrderId(data);
      setCart([]);

      setCustomer({
        customer_name: '',
        whatsapp: '',
        customer_email: '',
        destination_country: 'Indonesia',
        destination_city: '',
        destination_address: '',
        notes: '',
      });
    } catch (err) {
      console.error('Checkout error:', err);
      setCheckoutError(err.message || 'Pesanan gagal disimpan.');
    } finally {
      setCheckoutLoading(false);
    }
  }

  return (
    <div className="app">
      {/* NAVBAR */}
      <header className="navbar">
        <h2>KOREA JASTIP</h2>
        <a href="#cart" className="cart-link">
          🛒 Keranjang ({totalItems})
        </a>
      </header>

      {/* HERO */}
      <section className="hero">
        <h1>Temukan Produk Favoritmu</h1>
        <p>Titip beli berbagai produk pilihan langsung dari Korea.</p>
      </section>

      {/* KATALOG */}
      <main className="catalog">
        <h2>Katalog Produk</h2>

        <div className="categories">
          {categories.map((category) => (
            <button
              key={category}
              className={selectedCategory === category ? 'active' : ''}
              onClick={() => setSelectedCategory(category)}
            >
              {category}
            </button>
          ))}
        </div>

        {loading && <p>Memuat produk...</p>}
        {error && <p className="error">{error}</p>}

        {!loading && !error && filteredProducts.length === 0 && (
          <p>Belum ada produk tersedia.</p>
        )}

        <div className="product-grid">
          {filteredProducts.map((product) => (
            <div className="product-card" key={product.id}>
              {product.image_url ? (
                <img src={product.image_url} alt={product.name} />
              ) : (
                <div className="image-placeholder">No Image</div>
              )}

              <div className="product-info">
                <span className="product-category">{product.category}</span>

                <h3>{product.name}</h3>
                <p>{product.description}</p>

                <strong>{formatPrice(product.price_krw)}</strong>

                <button
                  className="add-cart-button"
                  onClick={() => addToCart(product)}
                >
                  + Tambah ke Keranjang
                </button>
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* KERANJANG */}
      <section className="cart-section" id="cart">
        <h2>🛒 Keranjang Belanja</h2>

        {cart.length === 0 ? (
          <p>Keranjang masih kosong.</p>
        ) : (
          <>
            {cart.map((item) => (
              <div className="cart-item" key={item.id}>
                <div className="cart-item-info">
                  <h3>{item.name}</h3>
                  <p>{formatPrice(item.price_krw)}</p>
                </div>

                <div className="quantity-control">
                  <button onClick={() => changeQuantity(item.id, -1)}>−</button>

                  <span>{item.quantity}</span>

                  <button onClick={() => changeQuantity(item.id, 1)}>+</button>
                </div>

                <strong>
                  {formatPrice(Number(item.price_krw) * item.quantity)}
                </strong>

                <button
                  className="remove-button"
                  onClick={() => removeFromCart(item.id)}
                >
                  Hapus
                </button>
              </div>
            ))}

            <div className="cart-total">
              <div>
                <span>Total produk:</span>
                <strong>{totalItems} item</strong>
              </div>

              <div>
                <span>Subtotal:</span>
                <strong>{formatPrice(totalPrice)}</strong>
              </div>
            </div>
          </>
        )}
      </section>

      {/* CHECKOUT */}
      {cart.length > 0 && (
        <section className="checkout-section" id="checkout">
          <h2>Informasi Pengiriman</h2>

          <form onSubmit={handleCheckout}>
            <label>Nama lengkap *</label>
            <input
              type="text"
              name="customer_name"
              value={customer.customer_name}
              onChange={handleCustomerChange}
              required
            />

            <label>Nomor WhatsApp *</label>
            <input
              type="tel"
              name="whatsapp"
              value={customer.whatsapp}
              onChange={handleCustomerChange}
              placeholder="Contoh: 628123456789"
              required
            />

            <label>Email (opsional)</label>
            <input
              type="email"
              name="customer_email"
              value={customer.customer_email}
              onChange={handleCustomerChange}
            />

            <label>Negara tujuan *</label>
            <input
              type="text"
              name="destination_country"
              value={customer.destination_country}
              onChange={handleCustomerChange}
              required
            />

            <label>Kota tujuan *</label>
            <input
              type="text"
              name="destination_city"
              value={customer.destination_city}
              onChange={handleCustomerChange}
              required
            />

            <label>Alamat pengiriman *</label>
            <textarea
              name="destination_address"
              value={customer.destination_address}
              onChange={handleCustomerChange}
              rows="3"
              required
            />

            <label>Catatan tambahan</label>
            <textarea
              name="notes"
              value={customer.notes}
              onChange={handleCustomerChange}
              rows="3"
            />

            {checkoutError && <p className="error">{checkoutError}</p>}

            <button
              type="submit"
              className="checkout-button"
              disabled={checkoutLoading}
            >
              {checkoutLoading ? 'Menyimpan Pesanan...' : 'BUAT PESANAN'}
            </button>
          </form>
        </section>
      )}

      {/* HASIL PESANAN */}
      {orderId && (
        <section className="order-success">
          <h2>Pesanan Berhasil Dibuat!</h2>
          <p>Nomor pesanan Anda:</p>
          <strong>{orderId}</strong>
          <p>
            Silakan simpan nomor pesanan ini untuk konfirmasi selanjutnya
            melalui WhatsApp.
          </p>
        </section>
      )}

      <footer>© 2026 KOREA JASTIP</footer>
    </div>
  );
}

export default App;
