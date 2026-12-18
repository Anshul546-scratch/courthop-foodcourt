import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  formatMoney,
  summarizeCart,
  type CartItem,
  type CheckoutResponse,
  type DietaryType,
  type ExploreResponse,
  type Mall,
  type MenuItem,
  type Outlet,
  type ParentOrder,
  type PaymentMethod,
} from '@foodcourt/shared';
import { mobileApi, setMobileCustomerSession } from './src/config';

type Tab = 'explore' | 'tray' | 'orders';

export default function App() {
  const [tab, setTab] = useState<Tab>('explore');
  const [malls, setMalls] = useState<Mall[]>([]);
  const [selectedMallId, setSelectedMallId] = useState('mall-orion');
  const [explore, setExplore] = useState<ExploreResponse | null>(null);
  const [allOutlets, setAllOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [outletIds, setOutletIds] = useState<string[]>([]);
  const [dietary, setDietary] = useState<DietaryType[]>([]);
  const [openOnly, setOpenOnly] = useState(false);

  // Multi-outlet Tray
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('Anshul Thakur');
  const [customerPhone, setCustomerPhone] = useState('9876543210');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [pendingCheckout, setPendingCheckout] =
    useState<CheckoutResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [paymentFeedback, setPaymentFeedback] = useState<string | null>(null);
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [showCustomerLogin, setShowCustomerLogin] = useState(false);
  const [loginType, setLoginType] = useState<'mobile' | 'email'>('mobile');
  const [loginContact, setLoginContact] = useState('');
  const [loginCode, setLoginCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);

  // Live Orders
  const [activeOrder, setActiveOrder] = useState<ParentOrder | null>(null);
  const [recentOrders, setRecentOrders] = useState<ParentOrder[]>([]);

  const cartSummary = useMemo(() => summarizeCart(cart), [cart]);

  useEffect(() => {
    mobileApi
      .listMalls()
      .then((res) => {
        setMalls(res.malls);
        if (res.malls.length > 0) setSelectedMallId(res.malls[0].id);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to reach API'),
      );
  }, []);

  useEffect(() => {
    if (!selectedMallId) return;
    mobileApi
      .exploreMall({
        mallId: selectedMallId,
        cuisines: [],
        outletIds: [],
        dietary: [],
      })
      .then((res) => setAllOutlets(res.outlets))
      .catch(() => {});
  }, [selectedMallId]);

  useEffect(() => {
    if (!selectedMallId) return;
    setLoading(true);
    mobileApi
      .exploreMall({
        mallId: selectedMallId,
        search: search || undefined,
        cuisines,
        outletIds,
        dietary,
        openOnly,
      })
      .then((res) => {
        setExplore(res);
        setError(null);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load outlets'),
      )
      .finally(() => setLoading(false));
  }, [selectedMallId, search, cuisines, outletIds, dietary, openOnly]);

  // Poll active order status every 4 seconds when viewing orders tab
  useEffect(() => {
    if (tab !== 'orders') return;
    let alive = true;
    const refresh = () => {
      mobileApi
        .listRecentOrders()
        .then((res) => {
          if (!alive) return;
          setRecentOrders(res.orders);
          if (activeOrder) {
            const match = res.orders.find((o) => o.id === activeOrder.id);
            if (match) setActiveOrder(match);
          }
        })
        .catch(() => {});
    };
    refresh();
    const id = setInterval(refresh, 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [tab, activeOrder?.id]);

  function toggleValue<T>(list: T[], val: T, setter: (next: T[]) => void) {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  }

  function addToCart(
    item: MenuItem,
    outlet: Pick<Outlet, 'id' | 'mallId' | 'name' | 'stallCode' | 'avgPrepMins' | 'emoji'>,
  ) {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItem.id === item.id);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { menuItem: item, outlet, quantity: 1 }];
    });
  }

  function updateQty(menuItemId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((c) =>
          c.menuItem.id === menuItemId
            ? { ...c, quantity: c.quantity + delta }
            : c,
        )
        .filter((c) => c.quantity > 0),
    );
  }

  async function startCheckout() {
    if (cart.length === 0) return;
    if (!customerToken) {
      setShowCustomerLogin(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await mobileApi.checkout({
        mallId: selectedMallId,
        customerName,
        customerPhone,
        paymentMethod,
        items: cart.map((c) => ({
          menuItemId: c.menuItem.id,
          quantity: c.quantity,
          notes: c.notes,
        })),
      });
      setPaymentFeedback(null);
      setPendingCheckout(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setBusy(false);
    }
  }

  async function sendCustomerCode() {
    try {
      setError(null);
      await mobileApi.requestCustomerOtp(loginType, loginContact);
      setCodeSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification code');
    }
  }

  async function verifyCustomerCode() {
    try {
      setError(null);
      const { token } = await mobileApi.verifyCustomerOtp(loginType, loginContact, loginCode);
      setMobileCustomerSession(token);
      setCustomerToken(token);
      setShowCustomerLogin(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify code');
    }
  }

  async function confirmSandboxPayment(outcome: 'SUCCESS' | 'FAILED') {
    if (!pendingCheckout) return;
    setBusy(true);
    try {
      const { order } = await mobileApi.confirmPayment({
        paymentId: pendingCheckout.paymentIntent.paymentId,
        outcome,
        method: paymentMethod,
      });
      if (outcome === 'FAILED') {
        setPaymentFeedback('Payment declined in sandbox. Retry or cancel.');
        return;
      }
      setCart([]);
      setPendingCheckout(null);
      setActiveOrder(order);
      setTab('orders');
    } catch (err) {
      setPaymentFeedback(
        err instanceof Error ? err.message : 'Payment confirmation failed',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.brand}>ShopHop</Text>
        <Text style={styles.subtitle}>
          {explore?.mall.name ?? 'Mall Food Court Ordering'}
        </Text>
      </View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {/* Body */}
      <View style={styles.body}>
        {tab === 'explore' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            {/* Mall Picker */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.pillRow}
            >
              {malls.map((mall) => {
                const active = mall.id === selectedMallId;
                return (
                  <TouchableOpacity
                    key={mall.id}
                    onPress={() => {
                      setSelectedMallId(mall.id);
                      setCuisines([]);
                      setOutletIds([]);
                      setCart([]);
                    }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {mall.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Search */}
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search dishes, cuisines, or stalls..."
              style={styles.searchInput}
            />

            {/* Cuisine Filters */}
            <Text style={styles.filterLabel}>Cuisines</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.pillRow}
            >
              {(explore?.availableCuisines ?? []).map((c) => {
                const active = cuisines.includes(c);
                return (
                  <TouchableOpacity
                    key={c}
                    onPress={() => toggleValue(cuisines, c, setCuisines)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {c}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Outlet Filters */}
            <Text style={styles.filterLabel}>Outlets</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.pillRow}
            >
              {allOutlets.map((o) => {
                const active = outletIds.includes(o.id);
                return (
                  <TouchableOpacity
                    key={o.id}
                    onPress={() => toggleValue(outletIds, o.id, setOutletIds)}
                    style={[styles.chip, active && styles.chipDark]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {o.emoji} {o.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Dietary & Open */}
            <View style={styles.dietRow}>
              {(['VEG', 'NON_VEG', 'VEGAN'] as DietaryType[]).map((d) => {
                const active = dietary.includes(d);
                return (
                  <TouchableOpacity
                    key={d}
                    onPress={() => toggleValue(dietary, d, setDietary)}
                    style={[styles.chip, active && styles.chipGreen]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {d.replace('_', '-')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                onPress={() => setOpenOnly((v) => !v)}
                style={[styles.chip, openOnly && styles.chipDark]}
              >
                <Text
                  style={[
                    styles.chipText,
                    openOnly && styles.chipTextActive,
                  ]}
                >
                  Open Only
                </Text>
              </TouchableOpacity>
            </View>

            {loading ? (
              <ActivityIndicator
                size="large"
                color="#EA580C"
                style={{ marginTop: 24 }}
              />
            ) : (
              explore?.outlets.map((outlet) => {
                const items = explore.items.filter(
                  (i) => i.outletId === outlet.id,
                );
                return (
                  <View key={outlet.id} style={styles.outletCard}>
                    <View style={styles.outletHeader}>
                      <Text style={styles.outletTitle}>
                        {outlet.emoji} {outlet.stallCode} · {outlet.name}
                      </Text>
                      <Text style={styles.outletMeta}>
                        ★ {outlet.rating} · ~{outlet.avgPrepMins}m
                      </Text>
                    </View>
                    <Text style={styles.outletTagline}>{outlet.tagline}</Text>

                    {items.map((item) => {
                      const qty =
                        cart.find((c) => c.menuItem.id === item.id)?.quantity ??
                        0;
                      return (
                        <View key={item.id} style={styles.dishRow}>
                          <View style={{ flex: 1, paddingRight: 12 }}>
                            <Text style={styles.dishName}>{item.name}</Text>
                            <Text style={styles.dishDesc}>
                              {item.dietaryType} · {item.cuisine} ·{' '}
                              {item.prepMins}m
                            </Text>
                            <Text style={styles.dishPrice}>
                              {formatMoney(
                                item.priceCents,
                                explore.mall.currency,
                              )}
                            </Text>
                          </View>

                          {qty === 0 ? (
                            <TouchableOpacity
                              disabled={!outlet.isOpen}
                              onPress={() => addToCart(item, outlet)}
                              style={styles.addBtn}
                            >
                              <Text style={styles.addBtnText}>+ Add</Text>
                            </TouchableOpacity>
                          ) : (
                            <View style={styles.qtyControl}>
                              <TouchableOpacity
                                onPress={() => updateQty(item.id, -1)}
                              >
                                <Text style={styles.qtyBtnText}>-</Text>
                              </TouchableOpacity>
                              <Text style={styles.qtyCount}>{qty}</Text>
                              <TouchableOpacity
                                onPress={() => updateQty(item.id, 1)}
                              >
                                <Text style={styles.qtyBtnText}>+</Text>
                              </TouchableOpacity>
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                );
              })
            )}
          </ScrollView>
        )}

        {tab === 'tray' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <Text style={styles.sectionTitle}>Multi-Outlet Tray</Text>
            {cartSummary.groups.length === 0 ? (
              <Text style={styles.emptyText}>
                Add dishes from one or more outlets to place a unified order.
              </Text>
            ) : (
              <>
                {cartSummary.groups.map((group) => (
                  <View key={group.outletId} style={styles.outletCard}>
                    <Text style={styles.outletTitle}>
                      {group.emoji} {group.outletName} ({group.stallCode})
                    </Text>
                    {group.items.map((entry) => (
                      <View key={entry.menuItem.id} style={styles.dishRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.dishName}>
                            {entry.menuItem.name}
                          </Text>
                          <Text style={styles.dishPrice}>
                            {formatMoney(
                              entry.menuItem.priceCents * entry.quantity,
                            )}
                          </Text>
                        </View>
                        <View style={styles.qtyControl}>
                          <TouchableOpacity
                            onPress={() => updateQty(entry.menuItem.id, -1)}
                          >
                            <Text style={styles.qtyBtnText}>-</Text>
                          </TouchableOpacity>
                          <Text style={styles.qtyCount}>{entry.quantity}</Text>
                          <TouchableOpacity
                            onPress={() => updateQty(entry.menuItem.id, 1)}
                          >
                            <Text style={styles.qtyBtnText}>+</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                ))}

                <View style={styles.outletCard}>
                  <Text style={styles.filterLabel}>Pickup Contact</Text>
                  <TextInput
                    value={customerName}
                    onChangeText={setCustomerName}
                    placeholder="Customer Name"
                    style={styles.searchInput}
                  />
                  <TextInput
                    value={customerPhone}
                    onChangeText={setCustomerPhone}
                    placeholder="Phone Number"
                    keyboardType="phone-pad"
                    style={styles.searchInput}
                  />

                  <Text style={styles.filterLabel}>Payment Method</Text>
                  <View style={styles.dietRow}>
                    {(['UPI', 'CARD', 'WALLET'] as PaymentMethod[]).map((m) => (
                      <TouchableOpacity
                        key={m}
                        onPress={() => setPaymentMethod(m)}
                        style={[
                          styles.chip,
                          paymentMethod === m && styles.chipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            paymentMethod === m && styles.chipTextActive,
                          ]}
                        >
                          {m}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.totalText}>
                    Total Payable: {formatMoney(cartSummary.totalCents)}
                  </Text>
                  <TouchableOpacity
                    disabled={busy}
                    onPress={startCheckout}
                    style={styles.payButton}
                  >
                    <Text style={styles.payButtonText}>
                      {busy ? 'Creating Order...' : 'Pay & Place Order'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        )}

        {tab === 'orders' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <Text style={styles.sectionTitle}>Live Pickup Tokens</Text>
            {recentOrders.length === 0 ? (
              <Text style={styles.emptyText}>No orders yet.</Text>
            ) : (
              recentOrders.map((ord) => (
                <View key={ord.id} style={styles.outletCard}>
                  <Text style={styles.outletTitle}>
                    {ord.mallName} · {formatMoney(ord.totalCents)}
                  </Text>
                  <Text style={styles.outletTagline}>
                    Order {ord.id} · Payment {ord.paymentStatus}
                  </Text>
                  {ord.outletOrders.map((sub) => (
                    <View key={sub.id} style={styles.tokenBox}>
                      <Text style={styles.tokenText}>
                        #{sub.pickupToken} · {sub.outletName}
                      </Text>
                      <Text style={styles.statusText}>{sub.status}</Text>
                    </View>
                  ))}
                </View>
              ))
            )}
          </ScrollView>
        )}
      </View>

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          onPress={() => setTab('explore')}
          style={styles.tabItem}
        >
          <Text
            style={[styles.tabText, tab === 'explore' && styles.tabTextActive]}
          >
            Explore
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setTab('tray')} style={styles.tabItem}>
          <Text style={[styles.tabText, tab === 'tray' && styles.tabTextActive]}>
            Tray ({cartSummary.itemCount})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setTab('orders')}
          style={styles.tabItem}
        >
          <Text
            style={[styles.tabText, tab === 'orders' && styles.tabTextActive]}
          >
            Live Orders
          </Text>
        </TouchableOpacity>
      </View>

      {/* Sandbox Payment Modal */}
      <Modal
        visible={Boolean(pendingCheckout)}
        transparent
        animationType="slide"
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.sectionTitle}>Sandbox Payment</Text>
            {pendingCheckout && (
              <Text style={styles.outletTagline}>
                Amount:{' '}
                {formatMoney(
                  pendingCheckout.paymentIntent.amountCents,
                  pendingCheckout.paymentIntent.currency,
                )}{' '}
                via {pendingCheckout.paymentIntent.method}
              </Text>
            )}
            {paymentFeedback && (
              <Text style={styles.errorText}>{paymentFeedback}</Text>
            )}
            <TouchableOpacity
              disabled={busy}
              onPress={() => confirmSandboxPayment('SUCCESS')}
              style={styles.successBtn}
            >
              <Text style={styles.payButtonText}>Simulate Success</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={busy}
              onPress={() => confirmSandboxPayment('FAILED')}
              style={styles.failBtn}
            >
              <Text style={styles.failBtnText}>Simulate Declined</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setPendingCheckout(null)}
              style={{ marginTop: 12, alignItems: 'center' }}
            >
              <Text style={styles.outletTagline}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <Modal visible={showCustomerLogin} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.sectionTitle}>Verify your account</Text>
            <Text style={styles.outletTagline}>Sign in with email or mobile before placing an order.</Text>
            {!codeSent && <View style={styles.dietRow}>
              {(['mobile', 'email'] as const).map((type) => <TouchableOpacity key={type} onPress={() => setLoginType(type)} style={[styles.chip, loginType === type && styles.chipActive]}><Text style={[styles.chipText, loginType === type && styles.chipTextActive]}>{type === 'mobile' ? 'Mobile' : 'Email'}</Text></TouchableOpacity>)}
            </View>}
            <TextInput value={codeSent ? loginCode : loginContact} onChangeText={codeSent ? setLoginCode : setLoginContact} keyboardType={codeSent ? 'number-pad' : loginType === 'mobile' ? 'phone-pad' : 'email-address'} placeholder={codeSent ? '6-digit verification code' : loginType === 'mobile' ? '+919876543210' : 'you@example.com'} style={styles.searchInput} />
            <TouchableOpacity onPress={codeSent ? verifyCustomerCode : sendCustomerCode} style={styles.payButton}><Text style={styles.payButtonText}>{codeSent ? 'Verify and continue' : 'Send verification code'}</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setShowCustomerLogin(false)} style={{ marginTop: 12, alignItems: 'center' }}><Text style={styles.outletTagline}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  brand: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  subtitle: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  body: { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 28 },
  errorBanner: { backgroundColor: '#FFE4E6', padding: 10 },
  errorText: { color: '#BE123C', fontSize: 12, fontWeight: '600' },
  pillRow: { marginBottom: 10 },
  chip: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
  },
  chipActive: { backgroundColor: '#EA580C', borderColor: '#EA580C' },
  chipDark: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  chipGreen: { backgroundColor: '#059669', borderColor: '#059669' },
  chipText: { fontSize: 12, color: '#334155', fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF' },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    marginBottom: 10,
  },
  filterLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  dietRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  outletCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  outletHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  outletTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  outletMeta: { fontSize: 12, fontWeight: '600', color: '#D97706' },
  outletTagline: { fontSize: 12, color: '#64748B', marginTop: 2, marginBottom: 8 },
  dishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
    marginTop: 10,
  },
  dishName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  dishDesc: { fontSize: 11, color: '#64748B', marginTop: 2 },
  dishPrice: { fontSize: 13, fontWeight: '700', color: '#0F172A', marginTop: 4 },
  addBtn: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  addBtnText: { color: '#C2410C', fontSize: 12, fontWeight: '700' },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EA580C',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 10,
  },
  qtyBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', paddingHorizontal: 4 },
  qtyCount: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A', marginBottom: 10 },
  emptyText: { fontSize: 13, color: '#64748B', marginTop: 12 },
  totalText: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginVertical: 10 },
  payButton: {
    backgroundColor: '#EA580C',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  payButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  tokenBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F1F5F9',
    padding: 10,
    borderRadius: 8,
    marginTop: 8,
  },
  tokenText: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  statusText: { fontSize: 12, fontWeight: '700', color: '#059669' },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  tabItem: { flex: 1, paddingVertical: 13, alignItems: 'center' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#64748B' },
  tabTextActive: { color: '#EA580C', fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  successBtn: {
    backgroundColor: '#059669',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  failBtn: {
    backgroundColor: '#FFE4E6',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 8,
  },
  failBtnText: { color: '#BE123C', fontSize: 13, fontWeight: '700' },
});
