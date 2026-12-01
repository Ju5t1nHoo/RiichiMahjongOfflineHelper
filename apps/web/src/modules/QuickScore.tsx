import { useEffect, useState } from 'react';
import { finalScores, type Mode, type RuleSnapshot } from '@riichi/rules';
import { games, players, type AuthUser } from '../api';
import { UMA_OPTIONS, RULE_FIELDS, CUSTOM_UMA, umaArray, fromRuleSnapshot } from '../ruleConfig';

const MODE_LABEL: Record<Mode, string> = { 4: '四人', 3: '三人', 2: '二人' };
const SEAT_POS: Record<Mode, string[]> = {
  4: ['top', 'left', 'bottom', 'right'],
  3: ['top', 'left', 'right'],
  2: ['top', 'bottom'],
};
const POS_LABEL: Record<string, string> = { top: '上', left: '左', bottom: '下', right: '右' };

export default function QuickScore({ user, prefill, onPrefillDone }: { user: AuthUser | null; prefill?: any | null; onPrefillDone?: () => void }) {
  const [mode, setMode] = useState<Mode>(4);
  const [allPlayers, setAllPlayers] = useState<any[]>([]);
  const [seatPlayers, setSeatPlayers] = useState<(string | null)[]>(Array(4).fill(null));
  const [scores, setScores] = useState<string[]>(Array(4).fill('')); // 百点单位文本，'' = 未填
  const [startPoints, setStartPoints] = useState(25000);
  const [oka, setOka] = useState(30000);
  const [umaLabel, setUmaLabel] = useState('10-5');
  const [customUma, setCustomUma] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<any | null>(null);
  const [pickerSeat, setPickerSeat] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [showRules, setShowRules] = useState(false);
  const [swapMode, setSwapMode] = useState(false);
  const [swapA, setSwapA] = useState<number | null>(null);

  useEffect(() => {
    players.list().then(setAllPlayers).catch(() => {});
  }, []);

  // 再来一局预填（录分局）：按原局的雀士 + 基础分/返点/马点预填，素点留空
  useEffect(() => {
    if (!prefill) return;
    const g = prefill;
    const m = g.mode as Mode;
    const r = fromRuleSnapshot(g.ruleSnapshot ?? {});
    setMode(m);
    const pids: (string | null)[] = Array(m).fill(null);
    for (const p of g.participants ?? []) {
      if (p.seat != null && p.seat >= 0 && p.seat < m) pids[p.seat] = p.playerId ?? null;
    }
    setSeatPlayers(pids);
    setScores(Array(m).fill(''));
    setStartPoints(Number(r.startPoints) || (m === 2 ? 50000 : 25000));
    setOka(Number(r.oka) || (m === 2 ? 50000 : 30000));
    setUmaLabel(r.uma ?? '');
    setCustomUma(r.umaCustom ?? '');
    setError(''); setSaved(null);
    onPrefillDone?.();
  }, [prefill]);

  const switchMode = (m: Mode) => {
    const r = RULE_FIELDS[m];
    setMode(m);
    setSeatPlayers(Array(m).fill(null));
    setScores(Array(m).fill(''));
    setStartPoints(Number(r.startPoints));
    setOka(Number(r.oka));
    setUmaLabel(r.uma);
    setCustomUma('');
    setError('');
    setSaved(null);
  };

  const umaArr = umaArray({ uma: umaLabel, umaCustom: customUma });

  // 素点：百点单位文本 → 点数值；null = 未填或非法（空 / 非整数）
  const parsed = scores.map((s) => {
    const t = s.trim();
    if (t === '') return null;
    const n = Number(t);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
    return n * 100;
  });
  const allFilled = parsed.every((p) => p !== null);
  const invalidAny = scores.some((s) => {
    const t = s.trim();
    if (t === '') return false;
    const n = Number(t);
    return !Number.isFinite(n) || !Number.isInteger(n);
  });
  const rawScores = allFilled ? (parsed as number[]) : [];
  const total = parsed.reduce<number>((a, b) => a + (b ?? 0), 0);
  const expect = startPoints * mode;
  const diff = total - expect;

  const dupId = new Set(seatPlayers.filter(Boolean)).size !== seatPlayers.filter(Boolean).length;
  const seatsFilled = seatPlayers.every((p) => !!p) && !dupId;
  const scoresOk = allFilled;
  const ptsOk = Number.isInteger(startPoints) && startPoints % 100 === 0 && Number.isInteger(oka) && oka % 100 === 0;
  const umaOk = umaArr.length === mode && umaArr.every((v) => Number.isInteger(v));
  const valid = seatsFilled && scoresOk && ptsOk && umaOk && total === expect;

  const buildRule = (): RuleSnapshot => ({
    length: '半庄战', startPoints, oka,
    honbaStick: mode === 3 ? 200 : 300, notenBappu: 3000,
    extendBelowOka: true, hanMin: '一番缚', kiriage: false,
    hakoshita: true, unlimitedTopRenchan: false,
    uma: umaArr, keepDecimal: true,
  });

  const results = umaOk && allFilled ? finalScores(rawScores, buildRule(), 0) : null;

  const save = async () => {
    setError('');
    if (!valid || !user) return;
    const participants = seatPlayers.map((pid, i) => ({ seat: i, playerId: pid!, finalRawScore: rawScores[i] }));
    try {
      const g = await games.quick({ mode, ruleSnapshot: buildRule(), participants });
      setSaved(g);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const nameOf = (id: string | null) => allPlayers.find((p) => p.id === id)?.name ?? '';
  const previewOrder = results ? results.map((r, i) => ({ i, ...r })).sort((a, b) => a.rank - b.rank) : [];
  const myPlayers = user ? allPlayers.filter((p) => p.boundUserIds?.includes(user.id)) : [];
  const q = search.trim().toLowerCase();
  const searched = q ? allPlayers.filter((p) => (p.name || '').toLowerCase().includes(q)) : [];
  const taken = (id: string) => seatPlayers.some((pid, k) => k !== pickerSeat && pid === id);
  const pick = (p: any) => { if (pickerSeat != null) setSeatPlayers(seatPlayers.map((pid, k) => (k === pickerSeat ? p.id : pid))); setPickerSeat(null); };
  const openPicker = (i: number) => { setSearch(''); setPickerSeat(i); };

  const toggleSwap = () => { setSwapMode((v) => !v); setSwapA(null); };
  const swapSeats = (a: number, b: number) => {
    setSeatPlayers(seatPlayers.map((p, k) => (k === a ? seatPlayers[b] : k === b ? seatPlayers[a] : p)));
    setScores(scores.map((s, k) => (k === a ? scores[b] : k === b ? scores[a] : s)));
  };
  const onSeatClick = (i: number) => {
    if (!swapMode) { openPicker(i); return; }
    if (swapA == null) setSwapA(i);
    else if (swapA === i) setSwapA(null);
    else { swapSeats(swapA, i); setSwapA(null); }
  };
  const fmtScore = (v: number) => (v > 0 ? '+' : '') + v;

  return (
    <div className="quick">
      <div className="sec-label">游戏模式</div>
      <div className="chips">
        {([4, 3, 2] as Mode[]).map((m) => (
          <button key={m} className={`chip ${mode === m ? 'on' : ''}`} onClick={() => switchMode(m)}>{MODE_LABEL[m]}</button>
        ))}
      </div>

      <div className="sec-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>各家雀士与终局素点（百点）</span>
        <button className={`chip ${swapMode ? 'on' : ''}`} onClick={toggleSwap}>{swapMode ? '完成交换' : '交换座位'}</button>
      </div>
      <div className="table">
        {SEAT_POS[mode].map((pos, i) => {
          const pid = seatPlayers[i];
          const nm = nameOf(pid);
          const r = results ? results[i] : null;
          const scCls = r ? (r.score > 0 ? 'pos' : r.score < 0 ? 'neg' : 'zero') : 'zero';
          return (
            <div key={pos} className="seat" style={{ gridArea: pos }}>
              <div
                className={`card qk-card ${swapMode ? 'swapable' : ''} ${swapA === i ? 'swap-sel' : ''}`}
                onClick={swapMode ? () => onSeatClick(i) : undefined}
              >
                <div className="name-row" style={{ cursor: 'pointer' }} onClick={swapMode ? undefined : () => openPicker(i)}>
                  <span className="avatar">{nm[0] || '?'}</span>
                  <span className="name">{nm || '选人'}</span>
                </div>
                <span className="badge">{POS_LABEL[pos]}</span>
                <input
                  className="qk-input"
                  type="text"
                  placeholder="—"
                  value={scores[i]}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setScores(scores.map((s, k) => (k === i ? e.target.value : s)))}
                />
                <div className="qk-score">
                  {r ? <span className={scCls}>{r.rank}位 {fmtScore(r.score)}</span> : <span className="zero">—</span>}
                </div>
              </div>
            </div>
          );
        })}
        <div className="center" style={{ gridArea: 'center' }}>
          {allFilled ? (
            <>
              <div className="sub">总分 {total}</div>
              <div className="sub">应为 {expect}</div>
              <div className="sub" style={{ fontWeight: 700 }}>{total === expect ? '✓ 总分正确' : `✗ ${diff > 0 ? `多 ${diff}` : `少 ${-diff}`}`}</div>
            </>
          ) : (
            <div className="sub">待填</div>
          )}
        </div>
      </div>

      {allPlayers.length === 0 && (
        <div className="save-msg">{user ? '暂无雀士，请先到「个人中心 → 雀士管理」创建。' : '暂无雀士（登录后可到个人中心创建）。'}</div>
      )}

      <div className="preview">
        {invalidAny && <div className="error">素点需为整数（百点单位）</div>}
        {dupId && <div className="error">同一雀士不能占多个座位</div>}
      </div>

      <button className="hf-more" onClick={() => setShowRules((v) => !v)}>
        {showRules ? '收起规则（基础分 / 返点 / 马点）' : '展开规则（基础分 / 返点 / 马点）'}
      </button>
      {showRules && (
        <div className="form" style={{ marginTop: 10 }}>
          <div className="form-row">
            <span className="fl">基础分</span>
            <input type="number" step={1} value={startPoints / 100} onChange={(e) => setStartPoints(Number(e.target.value) * 100)} />
          </div>
          <div className="form-row">
            <span className="fl">返点</span>
            <input type="number" step={1} value={oka / 100} onChange={(e) => setOka(Number(e.target.value) * 100)} />
          </div>
          <div className="form-row">
            <span className="fl">马点</span>
            <select
              value={umaLabel}
              onChange={(e) => { setUmaLabel(e.target.value); if (e.target.value !== CUSTOM_UMA) setCustomUma(''); }}
            >
              {UMA_OPTIONS[mode].map((o) => <option key={o} value={o}>{o}</option>)}
              <option value={CUSTOM_UMA}>自定义…</option>
            </select>
          </div>
          {umaLabel === CUSTOM_UMA && (
            <div className="field" style={{ padding: '0 16px 12px' }}>
              <input
                value={customUma}
                onChange={(e) => setCustomUma(e.target.value)}
                placeholder={`${mode} 个整数，逗号分隔，如 ${mode === 4 ? '30,10,-10,-30' : mode === 3 ? '30,0,-30' : '30,-30'}`}
              />
            </div>
          )}
          {!ptsOk && <div className="error">基础分/返点需为整数（百点单位）</div>}
          {!umaOk && <div className="error">马点需为 {mode} 个整数</div>}
        </div>
      )}

      {previewOrder.length > 0 && (
        <>
          <div className="sec-label">得点预览</div>
          <div className="list">
            {previewOrder.map((o) => (
              <div key={o.i} className="row">
                <span className="rank-num">{o.rank}</span>
                <span className="avatar">{nameOf(seatPlayers[o.i])[0] || '?'}</span>
                <div className="row-body">
                  <div className="row-name">{nameOf(seatPlayers[o.i]) || `座位 ${o.i + 1}`}</div>
                  <div className="row-sub">素点 {rawScores[o.i]}</div>
                </div>
                <div className="row-val">{o.score > 0 ? '+' : ''}{o.score}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {saved ? (
        <div className="preview">
          <div>已保存 · {MODE_LABEL[mode]} · 得点与顺位已计入统计</div>
          <button className="btn-primary" onClick={() => switchMode(mode)}>再录一局</button>
        </div>
      ) : (
        <>
          <button className="btn-primary" disabled={!valid || !user} onClick={save}>
            {user ? '保存并计入统计' : '登录后保存'}
          </button>
          {!user && <div className="save-msg">未登录只能试算与预览，登录后保存并计入统计。</div>}
        </>
      )}
      {error && <div className="error">{error}</div>}

      {pickerSeat != null && (
        <div className="sheet-mask" onClick={() => setPickerSeat(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sh-head">
              <span className="sh-title">座位 {pickerSeat + 1} · 选择雀士</span>
              <button className="sh-close" onClick={() => setPickerSeat(null)}>✕</button>
            </div>
            {myPlayers.length > 0 && (
              <>
                <div className="sec-label">我的雀士</div>
                <div className="list">
                  {myPlayers.map((p) => (
                    <div key={p.id} className={`row ${taken(p.id) ? 'disabled' : ''}`} onClick={() => !taken(p.id) && pick(p)}>
                      <span className="avatar">{p.name[0]}</span>
                      <div className="row-body"><div className="row-name">{p.name}</div>{taken(p.id) && <div className="row-sub">已选</div>}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
            <div className="sec-label">搜索雀士</div>
            <div className="field"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="输入名称搜索全局雀士" /></div>
            {q && (
              <div className="list">
                {searched.map((p) => (
                  <div key={p.id} className={`row ${taken(p.id) ? 'disabled' : ''}`} onClick={() => !taken(p.id) && pick(p)}>
                    <span className="avatar">{p.name[0]}</span>
                    <div className="row-body"><div className="row-name">{p.name}</div>{taken(p.id) && <div className="row-sub">已选</div>}</div>
                  </div>
                ))}
                {searched.length === 0 && <div className="placeholder">无匹配雀士</div>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
