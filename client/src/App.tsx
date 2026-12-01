import { useEffect, useState } from "react";
import {
  PRESET_TIMES,
  ASSESSMENT_NAME,
  timeRange,
  endTime,
} from "../../shared/booking-config.js";
import {
  Flower2,
  Sparkles,
  Heart,
  Clock3,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
} from "lucide-react";
type Slot = {
  id: string;
  date: string;
  time: string;
  available?: boolean;
  name?: string;
  phone?: string;
  service?: string;
  booking_id?: string;
};
const services = [
  {
    name: "孕期按摩",
    en: "PRENATAL MASSAGE",
    desc: "• 专注孕期舒适护理，安全护航\n• 放松腰背，改善水肿与不适",
    icon: Heart,
  },
  {
    name: "骨盆修复",
    en: "PELVIC CARE",
    desc: "• 改善骨盆松弛 & 骨盆倾斜\n• 练正体态，缓解腰骶酸痛",
    icon: Flower2,
  },
  {
    name: "腹直肌分离修复",
    en: "ABDOMINAL RECOVERY",
    desc: "• 收紧松弛腹核心\n• 改善小肚子突出，恢复平坦",
    icon: Sparkles,
  },
  {
    name: "盆底肌康复",
    en: "PELVIC FLOOR CARE",
    desc: "• 强化盆底肌功能\n• 改善漏尿，恢复盆底支撑力",
    icon: Flower2,
  },
  {
    name: "淋巴排毒",
    en: "LYMPHATIC CARE",
    desc: "• 促进淋巴循环，消除水肿\n• 减轻身体浮肿，畅通代谢",
    icon: Heart,
  },
  {
    name: "疼痛管理",
    en: "PAIN & COMFORT",
    desc: "• 缓解产后腰背/关节疼痛\n• 温和舒缓，改善酸痛不适",
    icon: Sparkles,
  },
  {
    name: "深层放松按摩",
    en: "DEEP RELAXATION",
    desc: "• 深层放松肌肉紧张，缓解疲劳压力\n• 促进身心放松，提升睡眠质量",
    icon: Heart,
  },
];
const localDate = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export default function Home() {
  const [admin, setAdmin] = useState(false),
    [password, setPassword] = useState(""),
    [logged, setLogged] = useState(false),
    [slots, setSlots] = useState<Slot[]>([]),
    [records, setRecords] = useState<Slot[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const [evaluationSelected, setEvaluationSelected] = useState(false),
    [serviceReminder, setServiceReminder] = useState<string | null>(null),
    [date, setDate] = useState(localDate()),
    [selected, setSelected] = useState(""),
    [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [success, setSuccess] = useState<{
      date: string;
      time: string;
      service: string;
      id: string;
    } | null>(null),
    [consent, setConsent] = useState(false),
    [month, setMonth] = useState(localDate().slice(0, 7)),
    [addDate, setAddDate] = useState(localDate()),
    [addTime, setAddTime] = useState("10:00"),
    [notice, setNotice] = useState(""),
    [endDate, setEndDate] = useState(localDate()),
    [editingId, setEditingId] = useState("");
  async function api(body?: object, isAdmin = false) {
    const res = await fetch(
      "/api/booking" + (!body && isAdmin ? "?admin=1" : ""),
      {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(isAdmin ? { Authorization: `Bearer ${password}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    const data = (await res.json()) as {
      slots: Slot[];
      error?: string;
      bookingId: string;
      ok?: boolean;
      message?: string;
    };
    if (!res.ok) throw new Error(data.error || "操作未完成，请重试");
    return data;
  }
  async function refresh() {
    try {
      setSlots((await api()).slots);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  async function login() {
    setBusy(true);
    setError("");
    try {
      setRecords((await api(undefined, true)).slots);
      setLogged(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function manage(body: object) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api(body, true);
      setEditingId("");
      setRecords((await api(undefined, true)).slots);
      await refresh();
      setNotice(result.message || "已保存");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function book(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !consent || !evaluationSelected) return;
    setBusy(true);
    setError("");
    const s = slots.find((s) => s.id === selected);
    try {
      const result = await api({
        action: "book",
        id: selected,
        name,
        phone,
        service: ASSESSMENT_NAME,
      });
      setSuccess({
        date: s!.date,
        time: s!.time,
        service: ASSESSMENT_NAME,
        id: result.bookingId.slice(0, 8).toUpperCase(),
      });
      setSelected("");
      setName("");
      setPhone("");
      setConsent(false);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  const [year, mon] = month.split("-").map(Number),
    offset = (new Date(year, mon - 1, 1).getDay() + 6) % 7,
    days = new Date(year, mon, 0).getDate();
  function shift(n: number) {
    const d = new Date(year, mon - 1 + n, 1);
    const m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    setMonth(m);
    setDate(m + "-01");
    setSelected("");
  }
  return (
    <>
      <header>
        <a className="brand" href="#">
          <Flower2 size={31} />
          <span>
            钟爱一生<small>产后修复中心</small>
          </span>
        </a>
        <nav>
          <a href="#care">护理项目</a>
          <a href="#about">关于我们</a>
          <a href="#booking">预约评估</a>
        </nav>
        <a className="nav-book" href="#booking">
          预约免费评估 <Sparkles size={15} />
        </a>
      </header>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">
              <span /> FOR THE MOTHER. FOR YOURSELF.
            </div>
            <h1>
              科学修复，
              <br />
              温柔守护<span>妈妈的健康与自信。</span>
            </h1>
            <p>
              专业 · 温暖 · 一对一定制
              <br />
              从孕期到产后，陪你找回舒适、从容的自己。
            </p>
            <a href="#booking" className="primary">
              预约免费评估 <Flower2 size={18} />
            </a>
            <div className="hero-note">
              <span className="tiny-flower">✳</span> 新妈专享 · 免费评估 · 每次
              1.5 小时
            </div>
          </div>
          <div
            className="hero-art"
            role="img"
            aria-label="柔粉色光影下的宁静护理空间"
          >
            <div className="arch">
              <div className="sunlight" />
              <div className="vase">
                <div className="stem s1" />
                <div className="stem s2" />
                <div className="stem s3" />
              </div>
              <div className="towels">
                <i />
                <i />
                <i />
              </div>
              <div className="bottle">
                <span>
                  钟爱
                  <br />
                  <small>BODY CARE</small>
                </span>
              </div>
              <div className="table" />
            </div>
            <div className="art-caption">
              A LITTLE TIME,
              <br />
              <em>just for you.</em>
            </div>
            <div className="floating-note">
              <Flower2 size={25} />
              <div>
                一份温柔，专属于你<small>YOUR MOMENT OF CALM</small>
              </div>
            </div>
          </div>
        </section>
        <div className="values">
          <span>
            <Heart />
            温柔呵护每一位妈妈
          </span>
          <span>
            <ShieldCheck />
            一对一专属护理时光
          </span>
          <span>
            <Clock3 />
            提前预约 · 从容安排
          </span>
        </div>
        <section className="care section" id="care">
          <div className="section-heading">
            <div>
              <div className="eyebrow">CARE, WITH INTENTION</div>
              <h2>从孕期到产后，全心照顾你。</h2>
            </div>
            <p>以下为护理内容介绍，请先预约一对一免费评估。</p>
          </div>
          <div className="service-grid">
            {services.map((s) => (
              <button
                key={s.name}
                className="service-card information-card"
                type="button"
                aria-haspopup="dialog"
                onClick={() => setServiceReminder(s.name)}
              >
                <div className="card-top">
                  <s.icon size={29} />
                </div>
                <small>{s.en}</small>
                <h3>{s.name}</h3>
                <p>{s.desc}</p>
                <div className="card-bottom">
                  <span>护理内容介绍</span>
                  <span>请先预约免费评估</span>
                </div>
              </button>
            ))}
          </div>
          <p className="care-note">
            新妈专享免费评估，每次预留 1.5
            小时。具体护理内容及费用经评估后沟通确认；评估与护理不替代医疗诊疗。
          </p>
        </section>
        <section className="booking section" id="booking">
          <div className="booking-intro">
            <div className="eyebrow">MAKE TIME FOR YOU</div>
            <h2>
              为你的恢复，
              <br />
              先做一次了解。
            </h2>
            <p>
              预约 1.5 小时的一对一免费评估，
              <br />
              从倾听你的需求开始。
            </p>
            <div className="chosen">
              <Flower2 />
              <div>
                <small>唯一可预约项目</small>
                <strong>{ASSESSMENT_NAME}</strong>
                <span>1.5 小时 / 时段 · 评估后安排护理</span>
              </div>
            </div>
            <div className="booking-help">
              预约须知
              <p>
                每次评估为 1.5 小时（90
                分钟），每个时段限一位顾客。预约成功即保留完整时段；如需改期或取消，请联系门店。
              </p>
              <p>
                营业时间：10:00–19:00，全年无休。预约时间均为美国洛杉矶时间，以日历开放时段为准。
              </p>
            </div>
          </div>
          <form className="booking-panel" onSubmit={book}>
            <button
              type="button"
              id="assessment-choice"
              className={
                "assessment-choice " + (evaluationSelected ? "active" : "")
              }
              aria-pressed={evaluationSelected}
              onClick={() => setEvaluationSelected(true)}
            >
              <Flower2 size={27} />
              <span>
                <small>唯一可预约项目</small>
                <strong>{ASSESSMENT_NAME}</strong>
                <span>1.5 小时（90 分钟） · 免费</span>
              </span>
              <span className="assessment-status">
                {evaluationSelected ? (
                  <>
                    <Check size={16} />
                    已选择
                  </>
                ) : (
                  "选择评估"
                )}
              </span>
            </button>
            <p className="assessment-instruction">
              请先选择一对一免费评估，再选择日期和时间。其他护理项目由评估后沟通安排。
            </p>
            <div className="panel-title">
              <h3>选择预约时间</h3>
              <span>01 / DATE & TIME</span>
            </div>
            <div className="calendar-head">
              <button
                type="button"
                aria-label="上个月"
                disabled={month <= localDate().slice(0, 7)}
                onClick={() => shift(-1)}
              >
                <ChevronLeft size={18} />
              </button>
              <strong>
                {year} 年 {mon} 月
              </strong>
              <button
                type="button"
                aria-label="下个月"
                onClick={() => shift(1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="calendar">
              {["一", "二", "三", "四", "五", "六", "日"].map((d) => (
                <span className="weekday" key={d}>
                  {d}
                </span>
              ))}
              {Array.from({ length: offset }, (_, i) => (
                <span key={"empty" + i} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const d = `${month}-${String(i + 1).padStart(2, "0")}`,
                  has = slots.some((s) => s.date === d);
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={d < localDate()}
                    className={
                      (d === date ? "selected " : "") + (has ? "has-slot" : "")
                    }
                    onClick={() => {
                      setDate(d);
                      setSelected("");
                    }}
                  >
                    {i + 1}
                    {has && <i />}
                  </button>
                );
              })}
            </div>
            <div className="legend">
              <i /> 有可预约时段
            </div>
            <div className="times">
              {slots
                .filter((s) => s.date === date)
                .map((s) => (
                  <button
                    type="button"
                    className={s.id === selected ? "selected" : ""}
                    onClick={() => setSelected(s.id)}
                    key={s.id}
                  >
                    {timeRange(s.time)}
                  </button>
                ))}
              {!slots.some((s) => s.date === date) && (
                <p className="empty">
                  {loading
                    ? "正在查询可预约时间…"
                    : "当天暂未开放预约，请选择有标记的日期。"}
                </p>
              )}
            </div>
            <div className="panel-title details">
              <h3>留下你的联系方式</h3>
              <span>02 / YOUR DETAILS</span>
            </div>
            <div className="fields">
              <label>
                你的称呼
                <input
                  required
                  maxLength={60}
                  autoComplete="name"
                  placeholder="怎么称呼你"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                联系电话
                <input
                  required
                  type="tel"
                  maxLength={25}
                  pattern="\+?[0-9\s()\-]{7,25}"
                  autoComplete="tel"
                  placeholder="用于预约联系"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
            </div>
            <label className="consent">
              <input
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              我同意门店使用以上信息联系本次预约。
            </label>
            {error && !admin && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button
              className="primary submit"
              disabled={busy || !selected || !consent || !evaluationSelected}
            >
              {busy ? "正在确认…" : "确认预约"}
              <Flower2 size={17} />
            </button>
            <p className="under-button">为自己留一点时间，是一件很美好的事。</p>
          </form>
        </section>
        <section className="store-info section" id="about">
          <div>
            <div className="eyebrow">VISIT OUR STUDIO</div>
            <h2>钟爱一生，温暖相伴。</h2>
            <p>产后修复中心 · Sacramento</p>
          </div>
          <div>
            <h3>门店地址</h3>
            <p>
              5613 Freeport Boulevard,
              <br />
              Sacramento, CA 95822
            </p>
            <h3>营业时间</h3>
            <p>10:00–19:00 · 全年无休</p>
          </div>
        </section>
        <section className="closing">
          <Flower2 size={30} />
          <h2>你照顾世界，我们照顾你。</h2>
          <p>A gentler journey back to yourself.</p>
        </section>
      </main>
      <footer>
        <a href="#" className="footer-brand">
          钟爱一生
        </a>
        <span>产后护理 · 身心舒缓 · 温柔陪伴</span>
        <button
          onClick={() => {
            setAdmin(true);
            setError("");
            setNotice("");
          }}
        >
          预约管理
        </button>
      </footer>
      {serviceReminder && (
        <div className="overlay">
          <section
            className="modal assessment-reminder"
            role="dialog"
            aria-modal="true"
            aria-labelledby="assessment-reminder-title"
          >
            <button
              type="button"
              className="close"
              aria-label="关闭评估提醒"
              onClick={() => setServiceReminder(null)}
            >
              <X />
            </button>
            <Flower2 size={32} />
            <h2 id="assessment-reminder-title">请先选择一对一免费评估</h2>
            <p>
              「{serviceReminder}」仅作护理内容介绍，不能直接预约。请先预约 1.5
              小时的一对一免费评估，再根据你的情况安排适合的护理。
            </p>
            <button
              type="button"
              className="primary"
              autoFocus
              onClick={() => {
                setServiceReminder(null);
                document.getElementById("assessment-choice")?.focus();
                document
                  .getElementById("assessment-choice")
                  ?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            >
              去选择一对一免费评估
            </button>
          </section>
        </div>
      )}
      {success && (
        <div className="overlay">
          <section
            className="modal success"
            role="dialog"
            aria-modal="true"
            aria-label="预约成功"
          >
            <div className="success-icon">
              <Check />
            </div>
            <h2>你的评估时段，已留好。</h2>
            <p>请保存以下预约信息。</p>
            <div className="receipt">
              <strong>{success.service}</strong>
              <p>
                {success.date} · {timeRange(success.time)}
              </p>
              <small>洛杉矶时间 · 1.5 小时</small>
              <p>预约编号 {success.id}</p>
            </div>
            <button className="primary" onClick={() => setSuccess(null)}>
              完成
            </button>
          </section>
        </div>
      )}
      {admin && (
        <div className="overlay">
          <section
            className="modal admin"
            role="dialog"
            aria-modal="true"
            aria-label="预约管理"
          >
            <button
              className="close"
              aria-label="关闭后台"
              onClick={() => {
                setAdmin(false);
                setLogged(false);
                setPassword("");
                setError("");
              }}
            >
              <X />
            </button>
            <div className="eyebrow">钟爱一生 · 管理后台</div>
            <h2>预约管理</h2>
            {!logged ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  login();
                }}
              >
                <p>输入管理密码，安排你的护理日程。</p>
                <label>
                  管理密码
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <button className="primary" disabled={busy}>
                  {busy ? "正在登录…" : "登录后台"}
                </button>
              </form>
            ) : (
              <>
                <div className="admin-stats">
                  <span>
                    <strong>
                      {records.filter((s) => s.booking_id).length}
                    </strong>{" "}
                    已预约
                  </span>
                  <span>
                    <strong>
                      {
                        records.filter(
                          (s) =>
                            !s.booking_id &&
                            s.available &&
                            s.date >= localDate(),
                        ).length
                      }
                    </strong>{" "}
                    开放时段
                  </span>
                </div>
                <h3>提前开放预约时段</h3>
                <p>
                  预设每天 10:00–19:00，每次评估 1.5 小时。选择日期范围（最多 31
                  天）即可批量开放；之后可逐个关闭或调整。已有预约不受影响。
                </p>
                <div className="preset-list">
                  {PRESET_TIMES.map((t) => (
                    <span key={t}>{timeRange(t)}</span>
                  ))}
                </div>
                <form
                  className="add-slot"
                  onSubmit={(e) => {
                    e.preventDefault();
                    manage({ action: "preset", date: addDate, endDate });
                  }}
                >
                  <label>
                    开始日期
                    <input
                      type="date"
                      required
                      min={localDate()}
                      value={addDate}
                      onChange={(e) => {
                        setAddDate(e.target.value);
                        if (endDate < e.target.value)
                          setEndDate(e.target.value);
                      }}
                    />
                  </label>
                  <label>
                    结束日期
                    <input
                      type="date"
                      required
                      min={addDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </label>
                  <button className="primary" disabled={busy}>
                    批量开放
                  </button>
                </form>
                <h3>{editingId ? "调整时段" : "自定义可预约时间"}</h3>
                <p>
                  可更改日期和开始时间，每个时段自动占用 90
                  分钟。不能与其他开放或已预约时段重叠。时间按洛杉矶时区显示。
                </p>
                <form
                  className="add-slot"
                  onSubmit={(e) => {
                    e.preventDefault();
                    manage({
                      action: editingId ? "move" : "add",
                      id: editingId,
                      date: addDate,
                      time: addTime,
                    });
                  }}
                >
                  <label>
                    日期
                    <input
                      type="date"
                      required
                      min={localDate()}
                      value={addDate}
                      onChange={(e) => setAddDate(e.target.value)}
                    />
                  </label>
                  <label>
                    开始时间
                    <input
                      type="time"
                      required
                      max="22:30"
                      value={addTime}
                      onChange={(e) => setAddTime(e.target.value)}
                    />
                    <small className="end-hint">结束：{endTime(addTime)}</small>
                  </label>
                  <button className="primary" disabled={busy}>
                    {editingId ? "保存调整" : "开放预约"}
                  </button>
                  {editingId && (
                    <button type="button" onClick={() => setEditingId("")}>
                      取消调整
                    </button>
                  )}
                </form>
                <h3>
                  时段与预约 <small>· {records.length}</small>
                </h3>
                <div className="records">
                  {!records.length && (
                    <p className="empty">
                      还没有时段。添加一个时间，顾客就可以预约。
                    </p>
                  )}
                  {records.map((s) => (
                    <div className="record" key={s.id}>
                      <div>
                        <strong>
                          {s.date} · {timeRange(s.time)}
                        </strong>
                        <p>
                          {s.booking_id
                            ? `${s.name} · ${s.phone}`
                            : s.available
                              ? "开放预约"
                              : "已关闭"}
                        </p>
                        {s.service && <small>{s.service}</small>}
                      </div>
                      <div className="record-actions">
                        {!s.booking_id && (
                          <button
                            disabled={busy}
                            onClick={() => {
                              setEditingId(s.id);
                              setAddDate(s.date);
                              setAddTime(s.time);
                              setNotice(
                                "请在上方修改日期或开始时间，再点击保存调整",
                              );
                            }}
                          >
                            调整时间
                          </button>
                        )}
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (s.booking_id) {
                              if (
                                window.confirm(
                                  "确认取消此预约？该时段将关闭，需重新开放才能预约。",
                                )
                              )
                                manage({ action: "cancel", id: s.id });
                            } else manage({ action: "toggle", id: s.id });
                          }}
                        >
                          {s.booking_id
                            ? "取消预约"
                            : s.available
                              ? "关闭时段"
                              : "重新开放"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
