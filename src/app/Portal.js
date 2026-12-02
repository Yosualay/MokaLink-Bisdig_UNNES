"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getMenuImageUrl, registerOwnerBusinessWithMenuImage } from "@/lib/owner-business";
import {
  clearDemoOrders,
  DEMO_BUSINESS_NAME,
  getDemoOrders,
  subscribeToDemoOrders,
  updateDemoOrder,
} from "@/lib/demo-orders";
import {
  getDemoFreemiumEnabled,
  setDemoFreemiumEnabled,
  subscribeToDemoFreemium,
} from "@/lib/demo-freemium";

const money = (value) => new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
}).format(value || 0);

const paymentStatusLabels = {
  awaiting_payment: "Menunggu pembayaran",
  pending_review: "Menunggu verifikasi",
  paid: "Lunas",
  rejected: "Bukti perlu diperbaiki",
};

const DEMO_PRODUCTS = [
  { id: "dp-1", name: "Ayam Geprek", price: 9000 },
  { id: "dp-2", name: "Paket Geprek Dada", price: 35000 },
  { id: "dp-3", name: "Paket Geprek Paha Atas", price: 35000 },
  { id: "dp-4", name: "Paket Geprek Paha Bawah", price: 32000 },
  { id: "dp-5", name: "Paket Geprek Sayap", price: 32000 },
  { id: "dp-6", name: "Ayam Geprek Sambal Matah", price: 28000 },
];

const subscriptionPlans = [
  { id: "freemium", price: 0, name: "Freemium", productLimit: 0, benefit: "Akses penuh dashboard, prioritas rekomendasi pelanggan, dan banner toko gratis." },
];

function LogoMark() {
  return <Image className="portal-logo-image" src="/lokalink-logo.png" alt="LokaLink" width={1837} height={1282} unoptimized />;
}

function PortalHeader({ onBack, user, onSignOut }) {
  return (
    <header className="portal-header">
      <button className="portal-brand" type="button" onClick={onBack} aria-label="Kembali ke LokaLink">
        <LogoMark />
      </button>
      <div className="portal-header-actions">
        {user && <span className="portal-user-email">{user.email}</span>}
        {user && <button className="portal-quiet-button" type="button" onClick={onSignOut}>Keluar</button>}
        <button className="portal-quiet-button" type="button" onClick={onBack}>Beranda</button>
      </div>
    </header>
  );
}

function Landing({ onSelect, onCustomer }) {
  return (
    <div className="portal-page">
      <PortalHeader onBack={() => {}} />
      <main className="portal-landing">
        <section className="portal-hero">
          <div className="portal-hero-copy">
            <span className="portal-kicker"><span /> EKOSISTEM LOKAL, SATU GENGGAMAN</span>
            <h1>Yang dekat,<br /><em>jadi lebih berarti.</em></h1>
            <p>Temukan UMKM sekitar, pesan langsung, dan tumbuh bersama komunitas lokal di LokaLink.</p>
            <div className="portal-hero-actions">
              <button className="portal-primary-button" type="button" onClick={onCustomer}>Jelajahi sebagai pelanggan <span aria-hidden="true">→</span></button>
              <button className="portal-secondary-button" type="button" onClick={() => onSelect("owner")}>Daftar UMKM</button>
            </div>
            <div className="portal-social-proof"><span className="portal-avatar-stack"><i>U</i><i>W</i><i>K</i></span><span><strong>Belanja dekat, dampaknya nyata.</strong><small>Dukung usaha lokal di sekitar kamu</small></span></div>
          </div>
          <div className="portal-hero-art" aria-label="Ilustrasi belanja produk lokal">
            <div className="portal-orbit portal-orbit-one" /><div className="portal-orbit portal-orbit-two" />
            <div className="portal-art-card portal-art-main"><span className="portal-art-icon">🥡</span><small>MENU FAVORIT</small><strong>Ayam Geprek<br />Sambal Matah</strong><span className="portal-art-rating">★ 4,9 <i>•</i> Dibuat lokal</span></div>
            <div className="portal-art-card portal-art-order"><span>✦</span><div><strong>Pesanan terkirim!</strong><small>Terima kasih dukung UMKM</small></div></div>
            <div className="portal-art-stamp">LOKAL<br />HEBAT</div>
          </div>
        </section>
        <section className="portal-roles">
          <div className="portal-section-heading"><div><span className="portal-kicker">MULAI DARI SINI</span><h2>Satu platform, banyak peluang.</h2></div><p>Pilih peranmu untuk masuk ke pengalaman LokaLink.</p></div>
          <div className="portal-role-grid">
            <button className="portal-role-card" type="button" onClick={onCustomer}><span className="portal-role-icon role-customer">⌕</span><span className="portal-role-copy"><strong>Pelanggan</strong><small>Temukan menu lokal dan pesan pre-order langsung.</small></span><span className="portal-role-arrow">↗</span></button>
            <button className="portal-role-card" type="button" onClick={() => onSelect("owner")}><span className="portal-role-icon role-owner">▤</span><span className="portal-role-copy"><strong>Daftar UMKM</strong><small>Daftarkan nama toko, daerah, serta daftar menu dan harganya.</small></span><span className="portal-role-arrow">↗</span></button>
            <button className="portal-role-card" type="button" onClick={() => onSelect("driver")}><span className="portal-role-icon role-driver">➜</span><span className="portal-role-copy"><strong>Pengantar</strong><small>Ambil order sekitar dan antar dengan mudah.</small></span><span className="portal-role-arrow">↗</span></button>
          </div>
        </section>
        <footer className="portal-footer"><span><LogoMark /></span><span>Merayakan usaha lokal, setiap hari.</span><span>© 2026 LokaLink</span></footer>
      </main>
    </div>
  );
}

function SignInForm({ role, onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const roleLabel = role === "owner" ? "pemilik UMKM" : "pengantar";

  async function submit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!supabase) {
      setError("Supabase belum dikonfigurasi. Periksa file .env.local.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim(), lokalink_role: role } },
        });
        if (authError) throw authError;
        if (data.session) onAuthenticated(data.user);
        else {
          setNotice("Akun dibuat. Periksa email untuk konfirmasi, lalu masuk kembali.");
          setMode("login");
        }
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        onAuthenticated(data.user);
      }
    } catch (authError) {
      setError(authError.message || "Tidak dapat masuk. Periksa email dan kata sandi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="portal-auth-form" onSubmit={submit}>
      <div className="portal-auth-heading"><span className="portal-kicker">{mode === "signup" ? "BUAT AKUN BARU" : "AKSES DASHBOARD"}</span><h2>{mode === "signup" ? `Daftar sebagai ${roleLabel}.` : `Selamat datang kembali.`}</h2><p>{mode === "signup" ? "Gunakan email aktifmu untuk membuat akun LokaLink." : "Masuk dengan akun yang terdaftar di LokaLink."}</p></div>
      {mode === "signup" && <label>Nama lengkap<input autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} required /></label>}
      <label>Email<input type="email" autoComplete="email" placeholder="nama@gmail.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
      <label>Kata sandi<input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={8} placeholder="Minimal 8 karakter" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      {notice && <p className="portal-notice" role="status">{notice}</p>}
      {error && <p className="portal-notice portal-error" role="alert">{error}</p>}
      <button className="portal-primary-button portal-auth-submit" type="submit" disabled={busy}>{busy ? "Memproses..." : mode === "signup" ? "Buat akun" : "Masuk ke dashboard"}</button>
      <p className="portal-auth-switch">{mode === "signup" ? "Sudah punya akun?" : "Belum punya akun?"} <button type="button" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(""); setNotice(""); }}>{mode === "signup" ? "Masuk" : "Daftar sekarang"}</button></p>
      <p className="portal-auth-help">Untuk demo tanpa akun, gunakan tombol <strong>Coba demo</strong>. Mode demo tidak mengubah data Supabase.</p>
    </form>
  );
}

function RolePanel({ role, user, onBack, onSignOut, onAuthenticated, authError }) {
  const [demo, setDemo] = useState(false);
  const [business, setBusiness] = useState(null);
  const [driver, setDriver] = useState(null);
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [newProductName, setNewProductName] = useState("");
  const [newProductPrice, setNewProductPrice] = useState("");
  const [businessImageFile, setBusinessImageFile] = useState(null);
  const [businessForm, setBusinessForm] = useState({ name: "", category: "Makanan", address: "", phone: "", products: [{ name: "", price: "" }] });
  const [driverForm, setDriverForm] = useState({ name: user?.user_metadata?.full_name || "", phone: "", vehicle: "Motor" });
  const [saving, setSaving] = useState(false);
  const [demoMenu, setDemoMenu] = useState(DEMO_PRODUCTS);
  const [sharedDemoOrders, setSharedDemoOrders] = useState([]);
  const [demoSubscriptions, setDemoSubscriptions] = useState([]);
  const [demoFreemiumActive, setDemoFreemiumActive] = useState(false);
  const [demoAvailable, setDemoAvailable] = useState(true);

  const loadData = useCallback(async () => {
    if (!user || !supabase) return;
    setLoading(true);
    setError("");
    try {
      if (role === "owner") {
        const { data: owners, error: ownerError } = await supabase
          .from("business_owners")
          .select("business_id, businesses(id, name, category, address, starting_price, products(id, name, price, image_path), business_subscriptions(id, plan_id, price_amount, promoted_product_ids, status, requested_at, starts_at, expires_at))")
          .eq("user_id", user.id);
        if (ownerError) throw ownerError;
        const businesses = (owners || []).map((row) => row.businesses).filter(Boolean);
        setBusiness(businesses[0] || null);
        setProducts(businesses[0]?.products || []);
        setSubscriptions(businesses[0]?.business_subscriptions || []);
        if (businesses.length) {
          const businessIds = businesses.map((item) => item.id);
          const { data: items, error: itemsError } = await supabase
            .from("order_items")
            .select("order_id, business_id, product_name, quantity, unit_price, orders!inner(id, order_number, buyer_name, phone, address, fulfillment, subtotal, admin_fee_base, admin_fee_rate_bps, admin_fee, delivery_fee, discount, total, status, payment_method, payment_status, delivery_status, created_at)")
            .in("business_id", businessIds)
            .order("created_at", { referencedTable: "orders", ascending: false });
          if (itemsError) throw itemsError;
          const grouped = new Map();
          for (const item of items || []) {
            const order = item.orders;
            const entry = grouped.get(order.id) || { ...order, items: [], revenue: 0 };
            entry.items.push(item);
            entry.revenue += Number(item.unit_price) * Number(item.quantity);
            grouped.set(order.id, entry);
          }
          setOrders([...grouped.values()]);
        } else setOrders([]);
      } else {
        const { data: driverData, error: driverError } = await supabase
          .from("delivery_drivers")
          .select("user_id, full_name, phone, vehicle, is_available")
          .eq("user_id", user.id)
          .maybeSingle();
        if (driverError) throw driverError;
        setDriver(driverData);
        if (driverData) {
          const [assignedResult, availableResult] = await Promise.all([
            supabase
              .from("orders")
              .select("id, order_number, buyer_name, phone, address, total, status, delivery_status, delivery_driver_id, created_at, order_items(business_name, product_name, quantity)")
              .eq("delivery_driver_id", user.id)
              .in("status", ["Siap diambil", "Selesai"])
              .order("created_at", { ascending: false }),
            supabase.rpc("list_available_delivery_orders"),
          ]);
          if (assignedResult.error) throw assignedResult.error;
          if (availableResult.error) throw availableResult.error;
          const availableOrders = (availableResult.data || []).map((order) => ({
            ...order,
            status: "Siap diambil",
            fulfillment: "Antar",
            buyer_name: "",
            order_items: [],
          }));
          setOrders([...(assignedResult.data || []), ...availableOrders]);
        }
      }
    } catch (loadError) {
      setError(`Gagal memuat data dashboard: ${loadError.message}`);
    } finally {
      setLoading(false);
    }
  }, [role, user]);

  useEffect(() => {
    if (demo) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadData();
    });
    return () => {
      active = false;
    };
  }, [demo, loadData, refresh]);

  useEffect(() => {
    if (!demo) return undefined;

    function syncDemoOrders() {
      try {
        setSharedDemoOrders(getDemoOrders());
        setError("");
      } catch (loadError) {
        setError(`Gagal memuat pesanan demo: ${loadError.message}`);
      }
    }

    syncDemoOrders();
    return subscribeToDemoOrders(syncDemoOrders);
  }, [demo]);

  useEffect(() => {
    if (!demo) return undefined;

    function syncDemoFreemium() {
      try {
        setDemoFreemiumActive(getDemoFreemiumEnabled());
        setError("");
      } catch (loadError) {
        setError(`Gagal memuat status Freemium demo: ${loadError.message}`);
      }
    }

    syncDemoFreemium();
    return subscribeToDemoFreemium(syncDemoFreemium);
  }, [demo]);

  const ownerMetrics = useMemo(() => {
    const metricOrders = demo
      ? sharedDemoOrders.filter((order) => order.business_name === DEMO_BUSINESS_NAME)
      : orders;
    const earnedOrders = demo ? metricOrders.filter((order) => order.status === "Selesai") : metricOrders;
    const today = new Date();
    const activeOrders = metricOrders.filter((order) => !["Selesai", "Dibatalkan"].includes(order.status));
    const todayRevenue = earnedOrders.filter((order) => new Date(order.created_at).toDateString() === today.toDateString()).reduce((sum, order) => sum + (order.revenue ?? order.total), 0);
    const weekly = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const amount = earnedOrders.filter((order) => new Date(order.created_at).toDateString() === date.toDateString()).reduce((sum, order) => sum + (order.revenue ?? order.total), 0);
      return { label: date.toLocaleDateString("id-ID", { weekday: "short" }), amount };
    });
    const peak = Math.max(...weekly.map((day) => day.amount), 1);
    return { activeOrders, todayRevenue, weekly: weekly.map((day) => ({ ...day, height: Math.max(8, Math.round(day.amount / peak * 100)) })) };
  }, [demo, orders, sharedDemoOrders]);

  async function registerBusiness(event) {
    event.preventDefault();
    await withSaving(async () => {
      await registerOwnerBusinessWithMenuImage(user, {
        name: businessForm.name,
        category: businessForm.category,
        description: "Menu dan layanan lokal pilihan.",
        address: businessForm.address,
        ownerName: user.user_metadata?.full_name || businessForm.name,
        phone: businessForm.phone,
        products: businessForm.products.map((product) => ({
          name: product.name.trim(),
          price: Number(product.price),
        })),
      }, businessImageFile);
      setBusinessImageFile(null);
      setNotice("UMKM disetujui otomatis dan langsung tampil di katalog pelanggan.");
      setRefresh((value) => value + 1);
    });
  }

  async function registerDriver(event) {
    event.preventDefault();
    await withSaving(async () => {
      const { error: rpcError } = await supabase.rpc("register_delivery_driver", {
        p_full_name: driverForm.name.trim(),
        p_phone: driverForm.phone.trim(),
        p_vehicle: driverForm.vehicle,
      });
      if (rpcError) throw rpcError;
      setNotice("Akun pengantar berhasil diaktifkan.");
      setRefresh((value) => value + 1);
    });
  }

  async function withSaving(action) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (actionError) {
      setError(actionError.message || "Perubahan tidak berhasil disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function addProduct(event) {
    event.preventDefault();
    if (demo) {
      setDemoMenu((items) => [...items, { id: `dp-${Date.now()}`, name: newProductName.trim(), price: Number(newProductPrice) }]);
      setNewProductName("");
      setNewProductPrice("");
      setNotice("Menu demo berhasil ditambahkan.");
      return;
    }
    await withSaving(async () => {
      const { error: insertError } = await supabase.from("products").insert({ business_id: business.id, name: newProductName.trim(), price: Number(newProductPrice) });
      if (insertError) throw insertError;
      setNewProductName("");
      setNewProductPrice("");
      setNotice("Menu berhasil ditambahkan ke katalog.");
      setRefresh((value) => value + 1);
    });
  }

  async function requestSubscription(planId, productIds) {
    const plan = subscriptionPlans.find((item) => item.id === planId);
    if (!plan) throw new Error("Paket langganan tidak ditemukan.");
    if (plan.id === "freemium") {
      if (demo) {
        try {
          setDemoFreemiumEnabled(true);
          setDemoFreemiumActive(true);
          setError("");
          setNotice("Freemium aktif: dashboard lengkap, rekomendasi prioritas, dan banner gratis.");
        } catch (activationError) {
          setError(`Gagal mengaktifkan Freemium demo: ${activationError.message}`);
        }
        return;
      }

      await withSaving(async () => {
        const { error: activationError } = await supabase.rpc("activate_freemium_subscription", {
          p_business_id: business.id,
        });
        if (activationError) throw activationError;
        setNotice("Freemium aktif: dashboard lengkap, rekomendasi prioritas, dan banner gratis.");
        setRefresh((value) => value + 1);
      });
      return;
    }

    if (demo) {
      setDemoSubscriptions([{
        id: `demo-subscription-${Date.now()}`,
        plan_id: plan.id,
        price_amount: plan.price,
        promoted_product_ids: productIds,
        status: "pending",
        requested_at: new Date().toISOString(),
      }]);
      setNotice("Permintaan demo tercatat. Paket belum aktif sampai pembayaran diverifikasi.");
      return;
    }

    await withSaving(async () => {
      const { error: insertError } = await supabase.from("business_subscriptions").insert({
        business_id: business.id,
        plan_id: plan.id,
        price_amount: plan.price,
        promoted_product_ids: productIds,
      });
      if (insertError) throw insertError;
      setNotice("Permintaan paket tercatat. Promosi aktif setelah pembayaran diverifikasi tim LokaLink.");
      setRefresh((value) => value + 1);
    });
  }

  async function changeOrderStatus(orderId, status) {
    if (demo) {
      updateSharedDemoOrder(orderId, {
        status,
        ...(status === "Selesai" ? { delivery_status: "Tidak perlu kurir" } : {}),
      }, "Status pesanan demo berhasil diperbarui.");
      return;
    }
    await withSaving(async () => {
      const { error: updateError } = await supabase.rpc("update_business_order_status", { p_order_id: orderId, p_status: status });
      if (updateError) throw updateError;
      setNotice("Status pesanan berhasil diperbarui.");
      setRefresh((value) => value + 1);
    });
  }

  async function claimOrder(orderId) {
    if (demo) {
      updateSharedDemoOrder(orderId, {
        delivery_driver_id: "demo-driver",
        delivery_status: "Dalam perjalanan",
      }, "Pesanan demo berhasil diambil.");
      return;
    }
    await withSaving(async () => {
      const { error: claimError } = await supabase.rpc("claim_delivery_order", { p_order_id: orderId });
      if (claimError) throw claimError;
      setNotice("Pesanan berhasil diambil. Selamat mengantar!");
      setRefresh((value) => value + 1);
    });
  }

  async function completeOrder(orderId) {
    if (demo) {
      updateSharedDemoOrder(orderId, {
        status: "Selesai",
        delivery_status: "Terkirim",
      }, "Pengantaran demo selesai. Pendapatan simulasi diperbarui.");
      return;
    }
    await withSaving(async () => {
      const { error: completeError } = await supabase.rpc("complete_delivery_order", { p_order_id: orderId });
      if (completeError) throw completeError;
      setNotice("Pengantaran selesai. Terima kasih!");
      setRefresh((value) => value + 1);
    });
  }

  async function toggleAvailability() {
    await withSaving(async () => {
      const { error: availabilityError } = await supabase.rpc("set_delivery_availability", { p_is_available: !driver.is_available });
      if (availabilityError) throw availabilityError;
      setRefresh((value) => value + 1);
    });
  }

  function updateSharedDemoOrder(orderId, changes, successMessage) {
    try {
      const nextOrders = updateDemoOrder(orderId, changes);
      if (!nextOrders) {
        setError("Pesanan demo tidak ditemukan. Perbarui dashboard lalu coba lagi.");
        return;
      }
      setSharedDemoOrders(nextOrders);
      setError("");
      setNotice(successMessage);
    } catch (updateError) {
      setError(`Gagal memperbarui pesanan demo: ${updateError.message}`);
    }
  }

  function resetSharedDemoOrders() {
    try {
      clearDemoOrders();
      setSharedDemoOrders([]);
      setError("");
      setNotice("Pesanan simulasi pelanggan telah direset.");
    } catch (resetError) {
      setError(`Gagal mereset pesanan demo: ${resetError.message}`);
    }
  }

  const title = role === "owner" ? "Ruang usaha" : "Mitra pengantar";
  const roleName = role === "owner" ? "Pemilik UMKM" : "Pengantar";
  const effectiveProducts = demo ? demoMenu : products;
  const effectiveOrders = demo
    ? sharedDemoOrders.filter((order) => role === "owner"
      ? order.business_name === DEMO_BUSINESS_NAME
      : order.fulfillment === "Antar")
    : orders;
  const effectiveSubscriptions = demo
    ? [
      ...demoSubscriptions.filter((subscription) => subscription.plan_id !== "freemium"),
      ...(demoFreemiumActive ? [{
        id: "demo-freemium",
        plan_id: "freemium",
        price_amount: 0,
        promoted_product_ids: [],
        status: "active",
        starts_at: null,
        expires_at: null,
      }] : []),
    ]
    : subscriptions;
  const activeDriverOrders = effectiveOrders.filter((order) => role === "driver" && order.status === "Siap diambil" && (demo ? order.delivery_driver_id === "demo-driver" : order.delivery_driver_id === user?.id));
  const availableDriverOrders = effectiveOrders.filter((order) => role === "driver" && order.status === "Siap diambil" && !order.delivery_driver_id);

  return (
    <div className="portal-page">
      <PortalHeader onBack={onBack} user={user} onSignOut={onSignOut} />
      <main className="portal-dashboard">
        <div className="portal-dashboard-top"><div><span className="portal-kicker">{roleName.toUpperCase()} · LOKALINK</span><h1>{demo ? "Dashboard demo" : `${title}${user?.user_metadata?.full_name ? `, ${user.user_metadata.full_name.split(" ")[0]}` : ""}`}</h1><p>{role === "owner" ? "Ringkasan usaha dan pesanan pelangganmu." : "Temukan pesanan di sekitar dan antar dengan nyaman."}</p></div><div className="portal-top-actions"><span className={`portal-live-pill${demo || !user ? " is-demo" : ""}`}><i />{demo ? "MODE DEMO" : user ? "AKUN AKTIF" : "BELUM MASUK"}</span>{demo && <button className="portal-secondary-button" type="button" onClick={resetSharedDemoOrders}>Reset pesanan demo</button>}<button className="portal-secondary-button" type="button" onClick={() => setRefresh((value) => value + 1)} disabled={loading || saving}>↻ Perbarui</button></div></div>
        {demo && <div className="portal-demo-banner"><strong>Simulasi tanpa transaksi sungguhan.</strong> Pesanan pelanggan tersimpan sementara di browser ini dan tersinkron antar-tab. Proses order pelanggan melalui dashboard ini; reset hanya menghapus pesanan demo.</div>}
        {notice && <p className="portal-notice" role="status">{notice}</p>}
        {error && <p className="portal-notice portal-error" role="alert">{error}</p>}
        {authError && <p className="portal-notice portal-error" role="alert">{authError}</p>}
        {!demo && !user && <section className="portal-auth-layout"><div className="portal-auth-aside"><span className="portal-auth-icon">{role === "owner" ? "▤" : "➜"}</span><h2>{role === "owner" ? "Daftarkan usaha lokalmu." : "Kelola aktivitas lokalmu dengan lebih mudah."}</h2><p>{role === "owner" ? "Masuk atau buat akun, lalu isi nama toko, daerah usaha, serta daftar menu dan harganya." : "Masuk dengan akun LokaLink atau daftar menggunakan email aktif. Demo dapat dicoba tanpa akun."}</p><button className="portal-demo-button" type="button" onClick={() => setDemo(true)}>Coba dashboard demo <span>→</span></button></div><SignInForm role={role} onAuthenticated={onAuthenticated} /></section>}
        {demo && role === "owner" && <OwnerDashboard demo business={{ name: "Ayam Geprek Arnold", category: "Makanan", address: "Jl. Mawar No. 12" }} products={effectiveProducts} orders={effectiveOrders} metrics={ownerMetrics} subscriptions={effectiveSubscriptions} saving={saving} onAddProduct={addProduct} productName={newProductName} setProductName={setNewProductName} productPrice={newProductPrice} setProductPrice={setNewProductPrice} onRequestSubscription={requestSubscription} onChangeStatus={changeOrderStatus} />}
        {demo && role === "driver" && <DriverDashboard demo driver={{ full_name: "Budi Santoso", vehicle: "Motor", is_available: demoAvailable }} orders={effectiveOrders} activeOrders={activeDriverOrders} availableOrders={availableDriverOrders} saving={saving} onClaim={claimOrder} onComplete={completeOrder} onToggleAvailability={() => setDemoAvailable((value) => !value)} />}
        {!demo && user && loading && <div className="portal-loading">Menyiapkan dashboard kamu…</div>}
        {!demo && user && !loading && role === "owner" && !business && <BusinessRegistrationForm form={businessForm} setForm={setBusinessForm} imageFile={businessImageFile} setImageFile={setBusinessImageFile} saving={saving} onSubmit={registerBusiness} />}
        {!demo && user && !loading && role === "driver" && !driver && <DriverRegistrationForm form={driverForm} setForm={setDriverForm} saving={saving} onSubmit={registerDriver} />}
        {!demo && user && !loading && role === "owner" && business && <OwnerDashboard business={business} products={effectiveProducts} orders={effectiveOrders} metrics={ownerMetrics} subscriptions={effectiveSubscriptions} saving={saving} onAddProduct={addProduct} productName={newProductName} setProductName={setNewProductName} productPrice={newProductPrice} setProductPrice={setNewProductPrice} onRequestSubscription={requestSubscription} onChangeStatus={changeOrderStatus} />}
        {!demo && user && !loading && role === "driver" && driver && <DriverDashboard driver={driver} orders={effectiveOrders} activeOrders={activeDriverOrders} availableOrders={availableDriverOrders} saving={saving} onClaim={claimOrder} onComplete={completeOrder} onToggleAvailability={toggleAvailability} />}
        <footer className="portal-dashboard-footer"><span>Butuh bantuan? <a href="mailto:bantuan@lokalink.id">Hubungi tim LokaLink</a></span><button type="button" onClick={onBack}>Ganti peran</button></footer>
      </main>
    </div>
  );
}

function BusinessRegistrationForm({ form, setForm, imageFile, setImageFile, saving, onSubmit }) {
  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }
  function updateProduct(index, field, value) {
    setForm((current) => ({
      ...current,
      products: current.products.map((product, productIndex) =>
        productIndex === index ? { ...product, [field]: value } : product,
      ),
    }));
  }
  return (
    <section className="portal-registration-card"><div className="portal-card-heading"><span className="portal-kicker">GABUNG DI LOKALINK</span><h2>Daftarkan UMKM kamu</h2><p>Isi nama toko, lokasi usaha, dan semua menu atau layanan yang ingin ditampilkan.</p></div>
      <form className="portal-form-grid" onSubmit={onSubmit}>
        <label>Nama toko<input maxLength={120} value={form.name} onChange={(event) => update("name", event.target.value)} required /></label>
        <label>Kategori<select value={form.category} onChange={(event) => update("category", event.target.value)}>{["Makanan", "Minuman", "Laundry", "Bengkel", "Cetak"].map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Daerah / alamat usaha<input maxLength={500} placeholder="Contoh: Kecamatan Sukajadi, Bandung" value={form.address} onChange={(event) => update("address", event.target.value)} required /></label>
        <label>Nomor WhatsApp<input type="tel" maxLength={40} value={form.phone} onChange={(event) => update("phone", event.target.value)} required /></label>
        <div className="portal-registration-products">
          <div className="portal-registration-products-heading"><div><strong>Menu atau layanan</strong><small>Tambahkan nama dan harga setiap item.</small></div><span>{form.products.length}/30</span></div>
          {form.products.map((product, index) => (
            <div className="portal-registration-product-row" key={index}>
              <label>Nama menu<input maxLength={120} placeholder="Contoh: Nasi ayam geprek" value={product.name} onChange={(event) => updateProduct(index, "name", event.target.value)} required /></label>
              <label>Harga (Rp)<input type="number" min="0" max="2147483647" step="1" placeholder="15000" value={product.price} onChange={(event) => updateProduct(index, "price", event.target.value)} required /></label>
              {form.products.length > 1 && <button className="portal-secondary-button portal-remove-registration-product" type="button" aria-label={`Hapus menu ${index + 1}`} onClick={() => setForm((current) => ({ ...current, products: current.products.filter((_, productIndex) => productIndex !== index) }))}>Hapus</button>}
            </div>
          ))}
          <button className="portal-secondary-button portal-add-registration-product" type="button" disabled={form.products.length >= 30} onClick={() => setForm((current) => ({ ...current, products: [...current.products, { name: "", price: "" }] }))}>＋ Tambah menu</button>
        </div>
        <label className="portal-upload-field">Foto menu<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setImageFile(event.target.files?.[0] || null)} required /><small>JPG, PNG, atau WebP · maksimal 5 MB</small>{imageFile && <span className="portal-file-name">{imageFile.name}</span>}</label>
        <button className="portal-primary-button" type="submit" disabled={saving}>{saving ? "Mendaftarkan…" : "Kirim pendaftaran UMKM"}</button>
      </form>
    </section>
  );
}

function DriverRegistrationForm({ form, setForm, saving, onSubmit }) {
  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }
  return (
    <section className="portal-registration-card"><div className="portal-card-heading"><span className="portal-kicker">GABUNG JADI MITRA</span><h2>Lengkapi profil pengantarmu</h2><p>Pesanan dan data pelanggan hanya dibagikan kepada pengantar yang telah terdaftar.</p></div>
      <form className="portal-form-grid" onSubmit={onSubmit}>
        <label>Nama lengkap<input maxLength={120} value={form.name} onChange={(event) => update("name", event.target.value)} required /></label>
        <label>Nomor telepon<input type="tel" maxLength={40} value={form.phone} onChange={(event) => update("phone", event.target.value)} required /></label>
        <label>Kendaraan<select value={form.vehicle} onChange={(event) => update("vehicle", event.target.value)}>{["Motor", "Sepeda", "Mobil"].map((item) => <option key={item}>{item}</option>)}</select></label>
        <button className="portal-primary-button" type="submit" disabled={saving}>{saving ? "Mendaftarkan…" : "Aktifkan akun pengantar"}</button>
      </form>
    </section>
  );
}

function OwnerDashboard({ demo = false, business, products, orders, metrics, subscriptions, saving, onAddProduct, productName, setProductName, productPrice, setProductPrice, onRequestSubscription, onChangeStatus }) {
  const revenueOrders = demo ? orders.filter((order) => order.status === "Selesai") : orders;
  const revenue = revenueOrders.reduce((sum, order) => sum + (order.revenue ?? order.total), 0);
  const average = revenueOrders.length ? Math.round(revenue / revenueOrders.length) : 0;
  const hasFullDashboard = subscriptions.some((subscription) =>
    subscription.plan_id === "freemium" && subscription.status === "active",
  );
  return (
    <div className="portal-owner-layout">
      <section className="portal-store-banner"><div className="portal-store-avatar">✦</div><div><span>{business.category || "UMKM"} · TOKO AKTIF</span><h2>{business.name}</h2><p>{business.address || "Alamat toko belum ditambahkan"}</p></div>{hasFullDashboard && <button className="portal-secondary-button" type="button" onClick={() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" })}>Kelola menu ↓</button>}</section>
      <SubscriptionPlans demo={demo} subscriptions={subscriptions} saving={saving} onRequestSubscription={onRequestSubscription} />
      {!hasFullDashboard && <section className="portal-card portal-dashboard-locked" role="status"><span className="portal-dashboard-lock-icon" aria-hidden="true">✦</span><h2>Dashboard lengkap menunggu Freemium</h2><p>Aktifkan paket Freemium gratis di atas untuk membuka ringkasan penjualan, pesanan pelanggan, dan pengelolaan menu.</p></section>}
      {hasFullDashboard && <div className="portal-metric-grid"><Metric label="Pendapatan" value={money(revenue)} icon="↗" hint="Akumulasi dari pesanan" /><Metric label="Pesanan masuk" value={orders.length} icon="▣" hint="Semua waktu" /><Metric label="Perlu diproses" value={metrics.activeOrders.length} icon="◷" hint="Pesanan aktif" /><Metric label="Rata-rata transaksi" value={money(average)} icon="◉" hint="Per pesanan" /></div>}
      {hasFullDashboard && <div className="portal-owner-grid">
        <section className="portal-card portal-chart-card"><div className="portal-card-heading"><div><span className="portal-kicker">PERFORMA TOKO</span><h2>Ringkasan penjualan</h2></div><span className="portal-chart-label">7 hari terakhir</span></div><div className="portal-chart"><div className="portal-chart-guides"><span>Rp  maks.</span><span>Rp  0</span></div><div className="portal-chart-bars">{metrics.weekly.map((day) => <div className="portal-chart-column" key={day.label}><span className="portal-chart-tooltip">{money(day.amount)}</span><i style={{ height: `${day.height}%` }} /><small>{day.label}</small></div>)}</div></div></section>
        <section className="portal-card portal-pending-card"><div className="portal-card-heading"><div><span className="portal-kicker">PERLU TINDAKAN</span><h2>Pesanan baru</h2></div><span className="portal-count-badge">{metrics.activeOrders.length}</span></div>{metrics.activeOrders.slice(0, 3).map((order) => <div className="portal-pending-row" key={order.id}><span className="portal-pending-dot" /><div><strong>{order.buyer_name}</strong><small>{order.order_number} · {order.items.length} item</small></div><b>{money(order.revenue ?? order.total)}</b></div>)}{metrics.activeOrders.length === 0 && <p className="portal-empty">Belum ada pesanan aktif. Pesanan pre-order akan muncul di sini.</p>}</section>
      </div>}
      {hasFullDashboard && <section className="portal-card portal-menu-card"><div className="portal-card-heading"><div><span className="portal-kicker">KATALOG TOKO</span><h2>Menu & layanan</h2><p>Atur daftar produk yang tampil di katalog pelanggan.</p></div><span className="portal-count-badge">{products.length} item</span></div><div className="portal-product-list">{products.map((product) => { const imageUrl = getMenuImageUrl(product.image_path); return <div className="portal-product-row" key={product.id}><span className="portal-product-thumb" style={imageUrl ? { backgroundImage: `url("${imageUrl}")` } : undefined}>{imageUrl ? "" : "✦"}</span><strong>{product.name}</strong><span>{money(product.price)}</span><span className="portal-product-active">Tersedia</span></div>; })}</div><form className="portal-add-product" onSubmit={onAddProduct}><label>Nama menu<input maxLength={120} placeholder="Contoh: Es Teh Jumbo" value={productName} onChange={(event) => setProductName(event.target.value)} required /></label><label>Harga<input type="number" min="0" step="1" placeholder="10000" value={productPrice} onChange={(event) => setProductPrice(event.target.value)} required /></label><button className="portal-primary-button" type="submit" disabled={saving}>＋ Tambah menu</button></form></section>}
      {hasFullDashboard && <section className="portal-card portal-orders-card"><div className="portal-card-heading"><div><span className="portal-kicker">PESANAN PRE-ORDER</span><h2>Pesanan pelanggan</h2><p>{demo ? "Pendapatan simulasi tercatat setelah pesanan selesai; pembayaran tidak dipungut." : "Pesanan QRIS hanya dapat diproses setelah pembayaran diverifikasi."}</p></div></div><div className="portal-orders-table"><div className="portal-orders-head"><span>PELANGGAN</span><span>PESANAN</span><span>RINGKASAN</span><span>STATUS</span><span>TINDAKAN</span></div>{orders.map((order) => {
        const paymentBlocked = order.payment_method === "QRIS" && order.payment_status !== "paid";
        const paymentStatus = paymentStatusLabels[order.payment_status] || "Pembayaran belum lunas";
        return <div className="portal-orders-row" key={order.id}><div><strong>{order.buyer_name}</strong><small>{order.phone}</small></div><div><strong>{order.order_number}</strong><small>{new Date(order.created_at).toLocaleDateString("id-ID")}</small></div><div><strong>{money(order.revenue ?? order.total)}</strong><small>{order.items.map((item) => `${item.product_name} × ${item.quantity}`).join(", ")}</small>{Number(order.admin_fee) > 0 && <small>Biaya admin pelanggan: {money(Number(order.admin_fee))}</small>}</div><div className="portal-order-status"><span className={`portal-status status-${order.status === "Selesai" ? "done" : order.status === "Dibatalkan" ? "cancelled" : "progress"}`}>{order.status}</span>{order.demo_order && <span className="portal-payment-status payment-demo">Demo · tidak ditagih</span>}{order.payment_method === "QRIS" && <span className={`portal-payment-status payment-${order.payment_status}`}>{paymentStatus}</span>}</div><div className="portal-order-actions">{paymentBlocked ? <span>{paymentStatus}</span> : <>{order.status === "Dipesan" && <button type="button" onClick={() => onChangeStatus(order.id, "Diproses")} disabled={saving}>Terima</button>}{order.status === "Diproses" && <button type="button" onClick={() => onChangeStatus(order.id, "Siap diambil")} disabled={saving}>Siapkan</button>}{order.status === "Siap diambil" && order.fulfillment === "Antar" && <span>{order.delivery_driver_id ? "Sedang diantar" : "Menunggu kurir"}</span>}{demo && order.status === "Siap diambil" && order.fulfillment === "Ambil sendiri" && <button type="button" onClick={() => onChangeStatus(order.id, "Selesai")} disabled={saving}>Tandai selesai</button>}</>}</div></div>;
      })}{orders.length === 0 && <p className="portal-empty">Pesanan yang masuk akan ditampilkan di sini.</p>}</div></section>}
    </div>
  );
}

function SubscriptionPlans({ demo, subscriptions, saving, onRequestSubscription }) {
  const freemiumSubscription = subscriptions.find((subscription) =>
    subscription.status === "active" && subscription.plan_id === "freemium",
  );
  const pendingSubscription = subscriptions.find((subscription) =>
    subscription.status === "pending" && subscription.plan_id !== "freemium",
  );

  return (
    <section className="portal-card portal-subscription-card">
      <div className="portal-card-heading portal-subscription-heading">
        <div><span className="portal-kicker">PAKET UMKM</span><h2>Paket yang berkembang bersama usahamu</h2><p>Satu paket gratis untuk membuka semua fitur usaha di LokaLink.</p></div>
      </div>
      {freemiumSubscription && <p className="portal-subscription-status" role="status">Freemium aktif gratis tanpa masa kedaluwarsa. Banner dan prioritas rekomendasi sudah aktif.</p>}
      {!freemiumSubscription && pendingSubscription && <p className="portal-subscription-status is-pending" role="status">Permintaan paket promosi lama masih menunggu verifikasi. Freemium tetap dapat diaktifkan.</p>}
      <article className="portal-plan-card portal-plan-freemium">
        <div className="portal-plan-hero">
          <span className="portal-plan-icon" aria-hidden="true">✦</span>
          <div className="portal-plan-title"><h3>Freemium</h3><p>Semua yang dibutuhkan untuk mengembangkan toko lokal.</p></div>
          <div className="portal-plan-price"><strong>Gratis</strong><small>selamanya</small></div>
        </div>
        <button className="portal-primary-button portal-plan-cta" type="button" disabled={Boolean(freemiumSubscription || saving)} onClick={() => onRequestSubscription("freemium", [])}>
          {saving ? "Mengaktifkan…" : freemiumSubscription ? "Paket Freemium aktif" : "Aktifkan Freemium gratis"}
        </button>
        <p className="portal-plan-terms">{demo ? "Mode demo · aktivasi tersimpan di browser ini" : "Tanpa biaya dan tanpa masa kedaluwarsa"}</p>
        <div className="portal-plan-benefits">
          <h3>Manfaat yang kamu dapatkan</h3>
          <ul>
            <li><span aria-hidden="true">✓</span>Dashboard UMKM lengkap: pesanan, menu, dan ringkasan pendapatan.</li>
            <li><span aria-hidden="true">✓</span>Toko selalu diprioritaskan di rekomendasi pelanggan.</li>
            <li><span aria-hidden="true">✓</span>Banner toko gratis dengan label Freemium di daftar UMKM.</li>
          </ul>
        </div>
      </article>
      <p className="portal-subscription-footnote">Aktifkan sekali dari dashboard; toko dan manfaat Freemium akan tetap aktif.</p>
    </section>
  );
}

function Metric({ label, value, icon, hint }) {
  return <article className="portal-metric"><span className="portal-metric-icon">{icon}</span><span className="portal-metric-label">{label}</span><strong>{value}</strong><small>{hint}</small></article>;
}

function DriverDashboard({ demo = false, driver, orders, activeOrders, availableOrders, saving, onClaim, onComplete, onToggleAvailability }) {
  const completed = orders.filter((order) => order.status === "Selesai").length;
  const deliveryEarnings = completed * 5000;
  return (
    <div className="portal-driver-layout">
      <section className="portal-driver-welcome"><div><span className="portal-kicker">PANEL PENGANTAR</span><h2>Hai, {driver.full_name?.split(" ")[0] || "Mitra"}!<br />Siap jalan hari ini?</h2><p>Ambil pesanan di sekitar dan antarkan dengan aman.</p></div><div className="portal-driver-status"><span className={`portal-live-pill${driver.is_available ? "" : " is-demo"}`}><i />{driver.is_available ? "SIAP MENGANTAR" : "SEDANG OFFLINE"}</span><button className="portal-secondary-button" type="button" onClick={onToggleAvailability} disabled={saving}>{driver.is_available ? "Jeda dulu" : "Aktifkan"}</button></div></section>
      <div className="portal-metric-grid portal-driver-metrics"><Metric label="Pengantaran selesai" value={completed} icon="✓" hint="Total pesanan selesai" /><Metric label="Estimasi pendapatan" value={money(deliveryEarnings)} icon="↗" hint="Rp 5.000 per pengantaran" /><Metric label="Siap diambil" value={availableOrders.length} icon="⌖" hint="Pesanan terdekat" /></div>
      <div className="portal-driver-grid"><section className="portal-card portal-map-card"><div className="portal-card-heading"><div><span className="portal-kicker">PETA AREA</span><h2>Pesanan di sekitarmu</h2></div><span className="portal-live-pill"><i />LIVE</span></div><div className="portal-map-illustration"><div className="portal-map-roads road-one" /><div className="portal-map-roads road-two" /><div className="portal-map-roads road-three" /><div className="portal-map-park">TAMAN<br />KOTA</div><span className="portal-map-pin pin-one">●</span><span className="portal-map-pin pin-two">●</span><span className="portal-map-pin pin-three">●</span><span className="portal-map-route" /><span className="portal-map-label">Area layanan LokaLink</span></div></section>
        <section className="portal-card portal-available-card"><div className="portal-card-heading"><div><span className="portal-kicker">ANTARAN AKTIF</span><h2>Pesanan di tanganmu</h2></div><span className="portal-count-badge">{activeOrders.length}</span></div>{activeOrders.map((order) => <DeliveryCard key={order.id} order={order} action="Selesaikan pengantaran" onAction={() => onComplete(order.id)} disabled={saving} />)}{activeOrders.length === 0 && <p className="portal-empty">Belum ada pesanan yang sedang kamu antar.</p>}</section></div>
      <section className="portal-card portal-available-list"><div className="portal-card-heading"><div><span className="portal-kicker">ORDER TERSEDIA</span><h2>Ambil pesanan baru</h2><p>Detail pelanggan dan alamat baru terlihat setelah pesanan diambil.</p></div><span className="portal-count-badge">{availableOrders.length} order</span></div>{availableOrders.map((order) => <DeliveryCard key={order.id} order={{ ...order, buyer_name: "", address: "" }} action="Ambil pesanan" onAction={() => onClaim(order.id)} disabled={saving || !driver.is_available} />)}{availableOrders.length === 0 && <p className="portal-empty">Belum ada order baru. Kami akan menampilkan pesanan setelah UMKM menyiapkannya.</p>}</section>
    </div>
  );
}

function DeliveryCard({ order, action, onAction, disabled }) {
  const items = order.item_summary || (order.order_items || order.items || []).map((item) => `${item.product_name} × ${item.quantity}`).join(", ");
  return <article className="portal-delivery-card"><div className="portal-delivery-marker">⌖</div><div className="portal-delivery-copy"><span>{order.order_number} · {order.fulfillment === "Antar" ? "Antar ke alamat" : "Ambil sendiri"}</span><strong>{order.buyer_name || order.business_names || "Pesanan baru"}</strong><small>{items || "Pesanan pelanggan"}</small>{order.address && <small className="portal-delivery-address">⌖ {order.address}</small>}</div><div className="portal-delivery-side"><strong>{money(order.total)}</strong><button className="portal-primary-button" type="button" onClick={onAction} disabled={disabled}>{action}</button></div></article>;
}

export default function Portal({ role, onSelectRole, onCustomer }) {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (active) {
        if (error) setAuthError(`Gagal memeriksa sesi akun: ${error.message}`);
        setUser(data.session?.user || null);
        setAuthReady(true);
      }
    }).catch(() => {
      if (active) {
        setAuthError("Gagal memeriksa sesi akun.");
        setAuthReady(true);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user || null);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setAuthError(`Gagal keluar: ${signOutError.message}`);
      return;
    }
    setUser(null);
    setAuthError("");
  }

  if (role === "landing") return <Landing onSelect={onSelectRole} onCustomer={onCustomer} />;

  return (
    <RolePanel
      key={role}
      role={role}
      user={authReady ? user : null}
      authError={authError}
      onBack={() => onSelectRole("landing")}
      onSignOut={signOut}
      onAuthenticated={setUser}
    />
  );
}
