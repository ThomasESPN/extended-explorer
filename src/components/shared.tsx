import { Link } from 'react-router-dom';
import { useAssets, type Assets, type ChangeRow, type SettlementRow, type Summary } from '../api/explorer';
import { compact, hexOf, int, short, time, ago } from '../lib/format';
import { DataTable, Hex, SettleLink, AssetLink } from './ui';

export function SettlementTable({ rows, limit }: { rows: SettlementRow[]; limit?: number }) {
  return (
    <DataTable
      limit={limit}
      rowKey={r => r.idx}
      rows={rows}
      cols={[
        { label: 'Settlement', get: r => r.idx, render: r => <SettleLink idx={r.idx} /> },
        { label: 'Time', get: r => r.t, render: r => <span title={time(r.t)}>{time(r.t)} <span className="muted">· {ago(r.t)}</span></span> },
        { label: 'Block', get: r => r.block, num: true, render: r => int(r.block) },
        { label: 'Transactions', get: r => r.applied, num: true, render: r => int(r.applied) },
        { label: 'Positions changed', get: r => r.positions_changed, num: true, render: r => int(r.positions_changed) },
        { label: 'Slots', get: r => r.slots, num: true, render: r => int(r.slots) },
        { label: 'DA bytes', get: r => r.diff_bytes, num: true, render: r => compact(r.diff_bytes) },
        { label: 'Settle tx', render: r => <Hex v={r.tx} /> },
      ]}
    />
  );
}

export function ChangeTable({ rows, limit }: { rows: ChangeRow[]; limit?: number }) {
  const { data: as } = useAssets();
  const subject = (s: string) => (s.startsWith('asset:') ? <AssetLink as={as} o={+s.slice(6)} /> : s);
  const val = (v: any) => {
    if (v == null) return <span className="muted">–</span>;
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    return <code title={s.length > 80 ? s : undefined}>{s.length > 80 ? s.slice(0, 80) + '…' : s}</code>;
  };
  return (
    <DataTable
      limit={limit}
      rows={rows}
      empty="No configuration changes."
      cols={[
        { label: 'Settlement', get: r => r.settle, render: r => <SettleLink idx={r.settle} /> },
        ...(rows.some(r => r.t) ? [{ label: 'Time', get: (r: ChangeRow) => r.t, render: (r: ChangeRow) => r.t ? ago(r.t) : '–' }] : []),
        { label: 'Subject', get: r => r.subject, render: r => subject(r.subject) },
        { label: 'Field', get: r => r.field, render: r => <span className="mono">{r.field}</span> },
        { label: 'Old', render: r => val(r.old) },
        { label: 'New', render: r => val(r.new) },
      ]}
    />
  );
}

export function StatusBanner({ d }: { d: Summary }) {
  const st = d.status;
  if (st.halted) {
    return <div className="banner bad"><span className="icon">✕</span><span>Indexer halted: the chain and the rebuilt state disagree. <code>{st.halted}</code></span></div>;
  }
  if (!st.caught_up) {
    return (
      <div className="banner warn"><span className="icon">…</span>
        <span>Catching up: scanned to block {int(st.cursor)} of {int(st.chain_head)}. Figures reflect the last indexed settlement.</span>
      </div>
    );
  }
  return (
    <div className="banner good"><span className="icon">✓</span>
      <span>Every settlement rebuilt from on-chain DA calldata; the rebuilt root matches the contract's proven root <code>{short(d.state_root)}</code>. <Link to="/verify">How to check this yourself.</Link></span>
    </div>
  );
}

export function effectDetail(data: Record<string, any>, as: Assets | undefined): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (k === 'asset' && as && as[v]) parts.push(`asset=${as[v].name}`);
    else parts.push(`${k}=${Array.isArray(v) ? hexOf(v).slice(0, 18) + '…' : v}`);
  }
  return parts.join(' ');
}

export const KIND_CLASS: Record<string, string> = {
  deposit: 'up', withdrawal: 'down', withdrawal_to_owner: 'down', liquidation: 'liq', deleverage: 'liq',
  vault_shares_minted: 'role',
};

export const KindPill = ({ kind }: { kind: string }) => <span className={'pill ' + (KIND_CLASS[kind] || '')}>{kind.replace(/_/g, ' ')}</span>;
