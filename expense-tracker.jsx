import { useState, useEffect, useCallback } from "react";

// ─── JWT Helpers ───────────────────────────────────────────────────────────────
function base64url(str) {
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
function makeJWT(payload) {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify(payload));
  return `${header}.${body}.sig`;
}
function parseJWT(token) {
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch { return null; }
}

// ─── In-memory "DB" ────────────────────────────────────────────────────────────
let _users = [];
let _expenses = [];
let _nextId = 1;

const CATEGORIES = ["Food", "Transport", "Shopping", "Health", "Entertainment", "Utilities", "Travel", "Education", "Other"];

const CAT_COLORS = {
  Food: "#f97316", Transport: "#3b82f6", Shopping: "#ec4899",
  Health: "#10b981", Entertainment: "#8b5cf6", Utilities: "#f59e0b",
  Travel: "#06b6d4", Education: "#6366f1", Other: "#94a3b8",
};

// ─── API simulation ────────────────────────────────────────────────────────────
const api = {
  signup: (username, password) => {
    if (_users.find(u => u.username === username)) return { error: "Username already exists" };
    const user = { id: _nextId++, username, password };
    _users.push(user);
    return { token: makeJWT({ userId: user.id, username }), username };
  },
  login: (username, password) => {
    const user = _users.find(u => u.username === username && u.password === password);
    if (!user) return { error: "Invalid credentials" };
    return { token: makeJWT({ userId: user.id, username }), username };
  },
  getExpenses: (token) => {
    const p = parseJWT(token);
    if (!p) return { error: "Unauthorized" };
    return _expenses.filter(e => e.userId === p.userId).sort((a, b) => b.createdAt - a.createdAt);
  },
  addExpense: (token, { category, amount, comments }) => {
    const p = parseJWT(token);
    if (!p) return { error: "Unauthorized" };
    const now = Date.now();
    const exp = { id: _nextId++, userId: p.userId, category, amount: parseFloat(amount), comments: comments || "", createdAt: now, updatedAt: now };
    _expenses.push(exp);
    return exp;
  },
  editExpense: (token, id, { category, amount, comments }) => {
    const p = parseJWT(token);
    if (!p) return { error: "Unauthorized" };
    const idx = _expenses.findIndex(e => e.id === id && e.userId === p.userId);
    if (idx === -1) return { error: "Not found" };
    _expenses[idx] = { ..._expenses[idx], category, amount: parseFloat(amount), comments: comments || "", updatedAt: Date.now() };
    return _expenses[idx];
  },
  deleteExpense: (token, id) => {
    const p = parseJWT(token);
    if (!p) return { error: "Unauthorized" };
    const before = _expenses.length;
    _expenses = _expenses.filter(e => !(e.id === id && e.userId === p.userId));
    return _expenses.length < before ? { ok: true } : { error: "Not found" };
  },
};

// ─── Format helpers ────────────────────────────────────────────────────────────
const fmt = {
  date: (ts) => new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
  time: (ts) => new Date(ts).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
  money: (n) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n),
};

// ─── Pie Chart ─────────────────────────────────────────────────────────────────
function PieChart({ data }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) return <div style={{ color: "var(--muted)", textAlign: "center", padding: "40px" }}>No expenses to visualize</div>;

  let cumAngle = 0;
  const slices = data.map(d => {
    const angle = (d.value / total) * 360;
    const start = cumAngle;
    cumAngle += angle;
    return { ...d, start, angle };
  });

  function polarToXY(cx, cy, r, deg) {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function describeArc(cx, cy, r, startAngle, endAngle) {
    const s = polarToXY(cx, cy, r, startAngle);
    const e = polarToXY(cx, cy, r, endAngle);
    const large = endAngle - startAngle > 180 ? 1 : 0;
    return `M${cx},${cy} L${s.x},${s.y} A${r},${r} 0 ${large},1 ${e.x},${e.y} Z`;
  }

  const [hovered, setHovered] = useState(null);

  return (
    <div style={{ display: "flex", gap: "32px", alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}>
      <div style={{ position: "relative" }}>
        <svg width="240" height="240" viewBox="0 0 240 240">
          {slices.map((s, i) => (
            <path
              key={i}
              d={describeArc(120, 120, s.angle < 360 ? (hovered === i ? 108 : 100) : 100, s.start, s.start + s.angle)}
              fill={s.color}
              stroke="var(--bg)"
              strokeWidth="2"
              style={{ cursor: "pointer", transition: "all 0.2s", filter: hovered === i ? "brightness(1.15)" : "none" }}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
            />
          ))}
          <circle cx="120" cy="120" r="52" fill="var(--card)" />
          {hovered !== null ? (
            <>
              <text x="120" y="114" textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily="inherit">{slices[hovered].label}</text>
              <text x="120" y="132" textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--text)" fontFamily="inherit">
                {((slices[hovered].value / total) * 100).toFixed(1)}%
              </text>
            </>
          ) : (
            <>
              <text x="120" y="114" textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily="inherit">Total</text>
              <text x="120" y="132" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--text)" fontFamily="inherit">
                {fmt.money(total)}
              </text>
            </>
          )}
        </svg>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: "160px" }}>
        {data.map((d, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "13px" }}>
            <span style={{ width: 12, height: 12, borderRadius: "3px", background: d.color, flexShrink: 0 }} />
            <span style={{ flex: 1, color: "var(--text)" }}>{d.label}</span>
            <span style={{ color: "var(--muted)", fontWeight: 600 }}>{fmt.money(d.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Modal ─────────────────────────────────────────────────────────────────────
function Modal({ title, onClose, children }) {
  return (
    <div style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 100,
      display: "flex", alignItems: "center", justifyContent: "center", padding: "16px",
      backdropFilter: "blur(4px)", animation: "fadeIn 0.15s ease"
    }} onClick={onClose}>
      <div style={{
        background: "var(--card)", borderRadius: "16px", padding: "28px",
        width: "100%", maxWidth: "440px", boxShadow: "0 24px 64px rgba(0,0,0,0.4)",
        border: "1px solid var(--border)", animation: "slideUp 0.2s ease"
      }} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
          <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700, color: "var(--text)" }}>{title}</h3>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted)", fontSize: "22px", lineHeight: 1, padding: "4px" }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ─── Expense Form ──────────────────────────────────────────────────────────────
function ExpenseForm({ initial, onSubmit, onCancel, loading }) {
  const [form, setForm] = useState(initial || { category: "Food", amount: "", comments: "" });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div>
        <label style={labelStyle}>Category</label>
        <select value={form.category} onChange={e => set("category", e.target.value)} style={inputStyle}>
          {CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label style={labelStyle}>Amount (₹)</label>
        <input type="number" min="0" step="0.01" placeholder="0.00" value={form.amount}
          onChange={e => set("amount", e.target.value)} style={inputStyle} />
      </div>
      <div>
        <label style={labelStyle}>Comments <span style={{ color: "var(--muted)", fontSize: "12px" }}>(optional)</span></label>
        <textarea placeholder="Add a note..." value={form.comments} onChange={e => set("comments", e.target.value)}
          rows={3} style={{ ...inputStyle, resize: "vertical" }} />
      </div>
      <div style={{ display: "flex", gap: "10px", marginTop: "4px" }}>
        <button onClick={onCancel} style={secondaryBtnStyle} disabled={loading}>Cancel</button>
        <button onClick={() => onSubmit(form)} style={primaryBtnStyle} disabled={loading || !form.amount || parseFloat(form.amount) <= 0}>
          {loading ? "Saving…" : "Save Expense"}
        </button>
      </div>
    </div>
  );
}

// ─── Shared Styles ─────────────────────────────────────────────────────────────
const inputStyle = {
  width: "100%", padding: "10px 14px", borderRadius: "10px", fontSize: "14px",
  border: "1.5px solid var(--border)", background: "var(--input-bg)",
  color: "var(--text)", outline: "none", boxSizing: "border-box", fontFamily: "inherit",
};
const labelStyle = { display: "block", marginBottom: "6px", fontSize: "13px", fontWeight: 600, color: "var(--text-secondary)" };
const primaryBtnStyle = {
  flex: 1, padding: "11px 20px", borderRadius: "10px", border: "none", cursor: "pointer",
  background: "var(--accent)", color: "#fff", fontWeight: 700, fontSize: "14px", fontFamily: "inherit",
};
const secondaryBtnStyle = {
  padding: "11px 20px", borderRadius: "10px", border: "1.5px solid var(--border)", cursor: "pointer",
  background: "transparent", color: "var(--text)", fontWeight: 600, fontSize: "14px", fontFamily: "inherit",
};

// ─── Auth Pages ────────────────────────────────────────────────────────────────
function AuthPage({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ username: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const submit = () => {
    setError("");
    if (!form.username.trim() || !form.password) return setError("Please fill all fields.");
    if (mode === "signup") {
      if (form.password !== form.confirm) return setError("Passwords do not match.");
      if (form.password.length < 4) return setError("Password must be at least 4 characters.");
    }
    setLoading(true);
    setTimeout(() => {
      const res = mode === "login" ? api.login(form.username.trim(), form.password) : api.signup(form.username.trim(), form.password);
      setLoading(false);
      if (res.error) return setError(res.error);
      onAuth(res.token, res.username);
    }, 400);
  };

  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "var(--bg)", padding: "24px",
    }}>
      <div style={{ width: "100%", maxWidth: "400px" }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: "40px" }}>
          <div style={{
            width: 56, height: 56, borderRadius: "16px", background: "var(--accent)",
            display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px",
            fontSize: "26px", boxShadow: "0 8px 24px var(--accent-glow)",
          }}>💰</div>
          <h1 style={{ margin: 0, fontSize: "26px", fontWeight: 800, color: "var(--text)", letterSpacing: "-0.5px" }}>SpendWise</h1>
          <p style={{ margin: "6px 0 0", color: "var(--muted)", fontSize: "14px" }}>Track every rupee, grow every day</p>
        </div>

        <div style={{
          background: "var(--card)", borderRadius: "20px", padding: "32px",
          border: "1px solid var(--border)", boxShadow: "0 8px 40px rgba(0,0,0,0.2)"
        }}>
          {/* Tab toggle */}
          <div style={{ display: "flex", background: "var(--input-bg)", borderRadius: "12px", padding: "4px", marginBottom: "28px" }}>
            {["login", "signup"].map(m => (
              <button key={m} onClick={() => { setMode(m); setError(""); }}
                style={{
                  flex: 1, padding: "9px", borderRadius: "9px", border: "none", cursor: "pointer",
                  background: mode === m ? "var(--accent)" : "transparent",
                  color: mode === m ? "#fff" : "var(--muted)",
                  fontWeight: 700, fontSize: "13px", textTransform: "capitalize", fontFamily: "inherit",
                  transition: "all 0.2s",
                }}>
                {m === "login" ? "Sign In" : "Sign Up"}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div>
              <label style={labelStyle}>Username</label>
              <input value={form.username} onChange={e => set("username", e.target.value)}
                placeholder="Enter username" style={inputStyle}
                onKeyDown={e => e.key === "Enter" && submit()} />
            </div>
            <div>
              <label style={labelStyle}>Password</label>
              <input type="password" value={form.password} onChange={e => set("password", e.target.value)}
                placeholder="Enter password" style={inputStyle}
                onKeyDown={e => e.key === "Enter" && submit()} />
            </div>
            {mode === "signup" && (
              <div>
                <label style={labelStyle}>Confirm Password</label>
                <input type="password" value={form.confirm} onChange={e => set("confirm", e.target.value)}
                  placeholder="Repeat password" style={inputStyle}
                  onKeyDown={e => e.key === "Enter" && submit()} />
              </div>
            )}
            {error && (
              <div style={{ background: "#fee2e2", border: "1px solid #fca5a5", borderRadius: "10px", padding: "10px 14px", color: "#b91c1c", fontSize: "13px" }}>
                {error}
              </div>
            )}
            <button onClick={submit} disabled={loading}
              style={{ ...primaryBtnStyle, flex: "none", marginTop: "4px", padding: "13px", fontSize: "15px" }}>
              {loading ? "Please wait…" : (mode === "login" ? "Sign In →" : "Create Account →")}
            </button>
          </div>
        </div>
        <p style={{ textAlign: "center", color: "var(--muted)", fontSize: "12px", marginTop: "20px" }}>
          Demo app — data lives in memory only
        </p>
      </div>
    </div>
  );
}

// ─── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const [token, setToken] = useState(null);
  const [username, setUsername] = useState("");
  const [expenses, setExpenses] = useState([]);
  const [activeTab, setActiveTab] = useState("expenses");
  const [showAdd, setShowAdd] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const loadExpenses = useCallback((t) => {
    const res = api.getExpenses(t || token);
    if (!res.error) setExpenses(res);
  }, [token]);

  useEffect(() => { if (token) loadExpenses(token); }, [token]);

  const handleAuth = (t, u) => { setToken(t); setUsername(u); };
  const logout = () => { setToken(null); setUsername(""); setExpenses([]); };

  const handleAdd = (form) => {
    setFormLoading(true);
    setTimeout(() => {
      const res = api.addExpense(token, form);
      setFormLoading(false);
      if (res.error) return showToast(res.error, "error");
      loadExpenses();
      setShowAdd(false);
      showToast("Expense added!");
    }, 300);
  };

  const handleEdit = (form) => {
    setFormLoading(true);
    setTimeout(() => {
      const res = api.editExpense(token, editTarget.id, form);
      setFormLoading(false);
      if (res.error) return showToast(res.error, "error");
      loadExpenses();
      setEditTarget(null);
      showToast("Expense updated!");
    }, 300);
  };

  const handleDelete = () => {
    api.deleteExpense(token, deleteTarget.id);
    loadExpenses();
    setDeleteTarget(null);
    showToast("Expense deleted.", "info");
  };

  // Pie data
  const catMap = {};
  expenses.forEach(e => { catMap[e.category] = (catMap[e.category] || 0) + e.amount; });
  const pieData = Object.entries(catMap).map(([k, v]) => ({ label: k, value: v, color: CAT_COLORS[k] || "#94a3b8" }))
    .sort((a, b) => b.value - a.value);

  const totalSpend = expenses.reduce((s, e) => s + e.amount, 0);

  if (!token) return (
    <>
      <GlobalStyles />
      <AuthPage onAuth={handleAuth} />
    </>
  );

  return (
    <>
      <GlobalStyles />
      <div style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "'DM Sans', sans-serif" }}>

        {/* Header */}
        <header style={{
          background: "var(--card)", borderBottom: "1px solid var(--border)",
          padding: "0 24px", display: "flex", alignItems: "center", justifyContent: "space-between",
          height: "64px", position: "sticky", top: 0, zIndex: 50,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "22px" }}>💰</span>
            <span style={{ fontWeight: 800, fontSize: "18px", color: "var(--text)", letterSpacing: "-0.3px" }}>SpendWise</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <span style={{ color: "var(--muted)", fontSize: "13px" }}>👋 {username}</span>
            <button onClick={logout} style={{ ...secondaryBtnStyle, padding: "7px 16px", fontSize: "13px" }}>Logout</button>
          </div>
        </header>

        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "28px 20px" }}>

          {/* Stats row */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px,1fr))", gap: "16px", marginBottom: "28px" }}>
            {[
              { label: "Total Spent", value: fmt.money(totalSpend), icon: "💸" },
              { label: "Expenses", value: expenses.length, icon: "📋" },
              { label: "Categories", value: Object.keys(catMap).length, icon: "🏷️" },
              { label: "This Month", value: fmt.money(expenses.filter(e => new Date(e.createdAt).getMonth() === new Date().getMonth()).reduce((s, e) => s + e.amount, 0)), icon: "📅" },
            ].map((s, i) => (
              <div key={i} style={{
                background: "var(--card)", borderRadius: "14px", padding: "18px 20px",
                border: "1px solid var(--border)",
              }}>
                <div style={{ fontSize: "22px", marginBottom: "8px" }}>{s.icon}</div>
                <div style={{ fontSize: "20px", fontWeight: 800, color: "var(--text)" }}>{s.value}</div>
                <div style={{ fontSize: "12px", color: "var(--muted)", marginTop: "2px" }}>{s.label}</div>
              </div>
            ))}
          </div>

          {/* Tab bar */}
          <div style={{ display: "flex", gap: "4px", marginBottom: "24px", background: "var(--card)", borderRadius: "14px", padding: "6px", border: "1px solid var(--border)", width: "fit-content" }}>
            {[["expenses", "📋 Expenses"], ["charts", "🥧 Analytics"]].map(([id, label]) => (
              <button key={id} onClick={() => setActiveTab(id)} style={{
                padding: "9px 20px", borderRadius: "10px", border: "none", cursor: "pointer",
                background: activeTab === id ? "var(--accent)" : "transparent",
                color: activeTab === id ? "#fff" : "var(--muted)",
                fontWeight: 700, fontSize: "13px", fontFamily: "inherit", transition: "all 0.2s",
              }}>{label}</button>
            ))}
          </div>

          {/* Expenses Tab */}
          {activeTab === "expenses" && (
            <div style={{ background: "var(--card)", borderRadius: "18px", border: "1px solid var(--border)", overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 24px", borderBottom: "1px solid var(--border)" }}>
                <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 700, color: "var(--text)" }}>All Expenses</h2>
                <button onClick={() => setShowAdd(true)} style={{ ...primaryBtnStyle, flex: "none", padding: "9px 18px", fontSize: "13px" }}>
                  + Add Expense
                </button>
              </div>

              {expenses.length === 0 ? (
                <div style={{ padding: "60px", textAlign: "center" }}>
                  <div style={{ fontSize: "48px", marginBottom: "12px" }}>🧾</div>
                  <p style={{ color: "var(--muted)", margin: 0 }}>No expenses yet. Add your first one!</p>
                </div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                    <thead>
                      <tr style={{ background: "var(--input-bg)" }}>
                        {["Category", "Amount", "Comments", "Created At", "Updated At", "Actions"].map(h => (
                          <th key={h} style={{ padding: "12px 20px", textAlign: "left", color: "var(--muted)", fontWeight: 600, whiteSpace: "nowrap" }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {expenses.map((e, i) => (
                        <tr key={e.id} style={{ borderTop: "1px solid var(--border)", transition: "background 0.15s" }}
                          onMouseEnter={el => el.currentTarget.style.background = "var(--row-hover)"}
                          onMouseLeave={el => el.currentTarget.style.background = "transparent"}>
                          <td style={{ padding: "14px 20px" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                              <span style={{ width: 10, height: 10, borderRadius: "3px", background: CAT_COLORS[e.category], flexShrink: 0 }} />
                              <span style={{ fontWeight: 600, color: "var(--text)" }}>{e.category}</span>
                            </span>
                          </td>
                          <td style={{ padding: "14px 20px", fontWeight: 700, color: "var(--accent)" }}>{fmt.money(e.amount)}</td>
                          <td style={{ padding: "14px 20px", color: "var(--muted)", maxWidth: "180px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {e.comments || <span style={{ opacity: 0.4 }}>—</span>}
                          </td>
                          <td style={{ padding: "14px 20px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                            <div>{fmt.date(e.createdAt)}</div>
                            <div style={{ fontSize: "11px", color: "var(--muted)" }}>{fmt.time(e.createdAt)}</div>
                          </td>
                          <td style={{ padding: "14px 20px", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                            <div>{fmt.date(e.updatedAt)}</div>
                            <div style={{ fontSize: "11px", color: "var(--muted)" }}>{fmt.time(e.updatedAt)}</div>
                          </td>
                          <td style={{ padding: "14px 20px" }}>
                            <div style={{ display: "flex", gap: "8px" }}>
                              <button onClick={() => setEditTarget(e)} style={{
                                padding: "6px 12px", borderRadius: "8px", border: "1.5px solid var(--border)",
                                background: "transparent", color: "var(--text)", cursor: "pointer", fontSize: "12px", fontWeight: 600, fontFamily: "inherit",
                              }}>Edit</button>
                              <button onClick={() => setDeleteTarget(e)} style={{
                                padding: "6px 12px", borderRadius: "8px", border: "1.5px solid #fca5a5",
                                background: "transparent", color: "#ef4444", cursor: "pointer", fontSize: "12px", fontWeight: 600, fontFamily: "inherit",
                              }}>Delete</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Analytics Tab */}
          {activeTab === "charts" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", flexWrap: "wrap" }}>
              <div style={{ background: "var(--card)", borderRadius: "18px", border: "1px solid var(--border)", padding: "28px", gridColumn: "1/-1" }}>
                <h3 style={{ margin: "0 0 24px", fontSize: "16px", fontWeight: 700, color: "var(--text)" }}>Category-wise Distribution</h3>
                <PieChart data={pieData} />
              </div>
              <div style={{ background: "var(--card)", borderRadius: "18px", border: "1px solid var(--border)", padding: "24px" }}>
                <h3 style={{ margin: "0 0 18px", fontSize: "15px", fontWeight: 700, color: "var(--text)" }}>Top Categories</h3>
                {pieData.slice(0, 5).map((d, i) => (
                  <div key={i} style={{ marginBottom: "14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "5px" }}>
                      <span style={{ fontSize: "13px", color: "var(--text)", fontWeight: 500 }}>{d.label}</span>
                      <span style={{ fontSize: "13px", color: "var(--muted)", fontWeight: 600 }}>{fmt.money(d.value)}</span>
                    </div>
                    <div style={{ height: "6px", borderRadius: "999px", background: "var(--input-bg)", overflow: "hidden" }}>
                      <div style={{ width: `${(d.value / pieData[0]?.value) * 100}%`, height: "100%", background: d.color, borderRadius: "999px", transition: "width 0.6s ease" }} />
                    </div>
                  </div>
                ))}
                {pieData.length === 0 && <p style={{ color: "var(--muted)", fontSize: "13px" }}>No data yet.</p>}
              </div>
              <div style={{ background: "var(--card)", borderRadius: "18px", border: "1px solid var(--border)", padding: "24px" }}>
                <h3 style={{ margin: "0 0 18px", fontSize: "15px", fontWeight: 700, color: "var(--text)" }}>Recent Activity</h3>
                {expenses.slice(0, 6).map((e, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: i < 5 ? "1px solid var(--border)" : "none" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: CAT_COLORS[e.category] }} />
                      <div>
                        <div style={{ fontSize: "13px", color: "var(--text)", fontWeight: 500 }}>{e.category}</div>
                        <div style={{ fontSize: "11px", color: "var(--muted)" }}>{fmt.date(e.createdAt)}</div>
                      </div>
                    </div>
                    <span style={{ fontWeight: 700, color: "var(--accent)", fontSize: "13px" }}>{fmt.money(e.amount)}</span>
                  </div>
                ))}
                {expenses.length === 0 && <p style={{ color: "var(--muted)", fontSize: "13px" }}>No expenses yet.</p>}
              </div>
            </div>
          )}
        </div>

        {/* Modals */}
        {showAdd && (
          <Modal title="Add New Expense" onClose={() => setShowAdd(false)}>
            <ExpenseForm onSubmit={handleAdd} onCancel={() => setShowAdd(false)} loading={formLoading} />
          </Modal>
        )}
        {editTarget && (
          <Modal title="Edit Expense" onClose={() => setEditTarget(null)}>
            <ExpenseForm initial={editTarget} onSubmit={handleEdit} onCancel={() => setEditTarget(null)} loading={formLoading} />
          </Modal>
        )}
        {deleteTarget && (
          <Modal title="Delete Expense" onClose={() => setDeleteTarget(null)}>
            <p style={{ color: "var(--text-secondary)", marginTop: 0 }}>
              Are you sure you want to delete this <strong>{deleteTarget.category}</strong> expense of <strong>{fmt.money(deleteTarget.amount)}</strong>? This cannot be undone.
            </p>
            <div style={{ display: "flex", gap: "10px" }}>
              <button onClick={() => setDeleteTarget(null)} style={secondaryBtnStyle}>Cancel</button>
              <button onClick={handleDelete} style={{ ...primaryBtnStyle, flex: 1, background: "#ef4444" }}>Delete</button>
            </div>
          </Modal>
        )}

        {/* Toast */}
        {toast && (
          <div style={{
            position: "fixed", bottom: "24px", right: "24px", zIndex: 200,
            background: toast.type === "error" ? "#ef4444" : toast.type === "info" ? "#64748b" : "var(--accent)",
            color: "#fff", padding: "12px 20px", borderRadius: "12px", fontSize: "14px", fontWeight: 600,
            boxShadow: "0 8px 24px rgba(0,0,0,0.3)", animation: "slideUp 0.2s ease",
          }}>
            {toast.msg}
          </div>
        )}
      </div>
    </>
  );
}

// ─── Global Styles ─────────────────────────────────────────────────────────────
function GlobalStyles() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');
      *, *::before, *::after { box-sizing: border-box; }
      body { margin: 0; }
      :root {
        --bg: #0f1117;
        --card: #1a1d27;
        --input-bg: #13151f;
        --border: #2a2d3a;
        --text: #f1f5f9;
        --text-secondary: #94a3b8;
        --muted: #64748b;
        --accent: #6366f1;
        --accent-glow: rgba(99,102,241,0.35);
        --row-hover: rgba(99,102,241,0.04);
      }
      select, input, textarea { color-scheme: dark; }
      input:focus, select:focus, textarea:focus {
        outline: none;
        border-color: var(--accent) !important;
        box-shadow: 0 0 0 3px rgba(99,102,241,0.15);
      }
      @keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }
      @keyframes slideUp { from { opacity: 0; transform: translateY(12px) } to { opacity: 1; transform: translateY(0) } }
      ::-webkit-scrollbar { width: 6px; height: 6px; }
      ::-webkit-scrollbar-track { background: var(--bg); }
      ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }
    `}</style>
  );
}
