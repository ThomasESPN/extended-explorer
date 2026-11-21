import { useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { fetchPosition, search } from '../api/explorer';
import { DataTable, PageHead, Panel } from '../components/ui';
import { NicknameEditor } from '../components/WalletTools';
import { isEvmAddress, isStarkKey, short, usd } from '../lib/format';
import {
  addToList, createList, deleteList, exportStore, importStore, NAME_MAX, removeFromList, renameList,
  setNickname, useWallets,
} from '../lib/wallets';

const NAMED = 'named';
const MAX_POSITIONS = 20;
const STATE_RANK: Record<string, number> = { deleveragable: 0, liquidatable: 1, healthy: 2 };

interface Summary { loading: boolean; positions: number; equity: number; risk: number; worst: string | null }

function useSummaries(wallets: string[]): Map<string, Summary> {
  const hits = useQueries({
    queries: wallets.map(a => ({ queryKey: ['search', a], queryFn: () => search(a), staleTime: 60_000 })),
  });
  const idsOf = wallets.map((_, i) => (hits[i].data || []).filter(h => h.kind === 'position').map(h => h.id).slice(0, MAX_POSITIONS));
  const ids = [...new Set(idsOf.flat())];
  const pos = useQueries({
    queries: ids.map(id => ({ queryKey: ['position', id], queryFn: () => fetchPosition(id), staleTime: 60_000 })),
  });
  const byId = new Map(ids.map((id, i) => [id, pos[i]]));
  const out = new Map<string, Summary>();
  wallets.forEach((a, i) => {
    const qs = idsOf[i].map(id => byId.get(id)!);
    const open = qs.map(q => q.data?.position).filter(Boolean) as NonNullable<Awaited<ReturnType<typeof fetchPosition>>['position']>[];
    out.set(a, {
      loading: hits[i].isPending || qs.some(q => q.isPending),
      positions: open.length,
      equity: open.reduce((s, p) => s + p.total_value_usd, 0),
      risk: open.reduce((s, p) => s + p.total_risk_usd, 0),
      worst: open.map(p => p.state).sort((x, y) => (STATE_RANK[x] ?? 3) - (STATE_RANK[y] ?? 3))[0] || null,
    });
  });
  return out;
}

function InlineName({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft == null) {
    return <button type="button" className="nick-edit big" onClick={() => setDraft(value)} title="Rename list"><span>{value}</span><i aria-hidden>✎</i></button>;
  }
  const save = () => { if (draft.trim()) onSave(draft); setDraft(null); };
  return (
    <input className="nick-input big" autoFocus value={draft} maxLength={NAME_MAX} aria-label="List name"
      onChange={e => setDraft(e.target.value)} onBlur={save}
      onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setDraft(null); }} />
  );
}

function AddWallet({ listId }: { listId: string }) {
  const [addr, setAddr] = useState('');
  const [name, setName] = useState('');
  const a = addr.trim();
  const valid = isEvmAddress(a) || isStarkKey(a);
  return (
    <form className="wl-add" onSubmit={e => {
      e.preventDefault();
      if (!valid) return;
      addToList(listId, a);
      if (name.trim()) setNickname(a, name);
      setAddr(''); setName('');
    }}>
      <input className="filter mono" value={addr} onChange={e => setAddr(e.target.value)} placeholder="0x… wallet address or Stark key" aria-label="Wallet address" spellCheck={false} />
      <input className="filter" value={name} maxLength={NAME_MAX} onChange={e => setName(e.target.value)} placeholder="Nickname (optional)" aria-label="Nickname" />
      <button className="btn" type="submit" disabled={!valid}>Add wallet</button>
      {a && !valid && <span className="down small">Not an EVM address or Stark key.</span>}
    </form>
  );
}

function WalletTable({ wallets, listId }: { wallets: string[]; listId: string | null }) {
  const sums = useSummaries(wallets);
  const { lists } = useWallets();
  const cell = (a: string, f: (s: Summary) => ReactNode) => {
    const s = sums.get(a);
    return !s || s.loading ? <span className="muted">…</span> : f(s);
  };
  return (
    <DataTable
      rows={wallets}
      rowKey={a => a}
      empty={listId ? 'No wallet in this list yet. Add one above, or use “Add to list” on any wallet page.' : 'No nickname yet. Name a wallet from its page or from a list.'}
      cols={[
        { label: 'Nickname', render: a => <NicknameEditor addr={a} placeholder="Add nickname" /> },
        { label: 'Wallet', get: a => a, render: a => <Link className="mono" to={'/wallet/' + a} title={a}>{short(a, 8, 6)}</Link> },
        { label: 'Positions', num: true, get: a => sums.get(a)?.positions ?? -1, render: a => cell(a, s => s.positions) },
        { label: 'Equity', num: true, get: a => sums.get(a)?.equity ?? -1, render: a => cell(a, s => (s.positions ? usd(s.equity) : '–')) },
        { label: 'Risk', num: true, get: a => sums.get(a)?.risk ?? -1, render: a => cell(a, s => (s.positions ? usd(s.risk) : '–')) },
        { label: 'Health', get: a => STATE_RANK[sums.get(a)?.worst || ''] ?? 9, render: a => cell(a, s => (s.worst ? <span className={'pill ' + s.worst}>{s.worst}</span> : <span className="muted">no open position</span>)) },
        ...(listId ? [] : [{ label: 'Lists', get: (a: string) => lists.filter(l => l.wallets.includes(a)).length, render: (a: string) => lists.filter(l => l.wallets.includes(a)).map(l => l.name).join(', ') || <span className="muted">–</span> }]),
        {
          label: '', render: a => listId
            ? <button className="btn quiet" title="Remove from this list" onClick={() => removeFromList(listId, a)}>Remove</button>
            : <button className="btn quiet" title="Forget this nickname" onClick={() => setNickname(a, '')}>Forget name</button>,
        },
      ]}
    />
  );
}

export default function Watchlists() {
  const { lists, names } = useWallets();
  const [params, setParams] = useSearchParams();
  const [newName, setNewName] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const named = Object.keys(names);
  const selected = params.get('list') || lists[0]?.id || NAMED;
  const current = lists.find(l => l.id === selected) || null;
  const view = current ? current.id : NAMED;
  const select = (id: string) => setParams(id === (lists[0]?.id || NAMED) ? {} : { list: id }, { replace: true });

  const create = () => {
    if (!newName.trim()) return;
    const id = createList(newName);
    setNewName('');
    setParams({ list: id }, { replace: true });
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportStore()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `extended-watchlists-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = importStore(await f.text());
      setNote({ ok: true, text: `Imported ${r.lists} list${r.lists === 1 ? '' : 's'} (${r.wallets} new wallet${r.wallets === 1 ? '' : 's'}) and ${r.names} nickname${r.names === 1 ? '' : 's'}.` });
    } catch {
      setNote({ ok: false, text: 'That file is not a watchlist backup.' });
    }
    if (file.current) file.current.value = '';
  };

  return (
    <>
      <PageHead
        title="Watchlists"
        sub="Group wallets into lists and give them nicknames. Everything is saved in this browser only; export a backup to keep it or move it elsewhere."
        right={<>
          <button className="btn" onClick={download} disabled={!lists.length && !named.length}>Export</button>
          <button className="btn" onClick={() => file.current?.click()}>Import</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => upload(e.target.files?.[0])} />
        </>}
      />
      {note && <p className={'wl-note ' + (note.ok ? 'up' : 'down')} role="status">{note.text}</p>}
      <div className="wl">
        <aside className="panel wl-side" aria-label="Lists">
          <ul>
            {lists.map(l => (
              <li key={l.id} aria-current={view === l.id} onClick={() => select(l.id)}>
                <span>{l.name}</span><span className="muted mono">{l.wallets.length}</span>
              </li>
            ))}
            <li aria-current={view === NAMED} onClick={() => select(NAMED)} className="wl-named">
              <span>Named wallets</span><span className="muted mono">{named.length}</span>
            </li>
          </ul>
          <form className="wl-new" onSubmit={e => { e.preventDefault(); create(); }}>
            <input className="filter" value={newName} maxLength={NAME_MAX} placeholder="New list…" onChange={e => setNewName(e.target.value)} aria-label="New list name" />
            <button className="btn" type="submit" disabled={!newName.trim()}>Create</button>
          </form>
        </aside>

        {current ? (
          <Panel
            title={<InlineName value={current.name} onSave={v => renameList(current.id, v)} />}
            sub={`${current.wallets.length} wallet${current.wallets.length === 1 ? '' : 's'} · created ${new Date(current.created).toLocaleDateString()}`}
            right={<button className="btn quiet" onClick={() => {
              if (window.confirm(`Delete the list “${current.name}”? Nicknames are kept.`)) { deleteList(current.id); setParams({}, { replace: true }); }
            }}>Delete list</button>}
            pad={false}
          >
            <AddWallet listId={current.id} />
            <WalletTable wallets={current.wallets} listId={current.id} />
          </Panel>
        ) : (
          <Panel title="Named wallets" sub="Every wallet you have given a nickname, in any list or none." pad={false}>
            <WalletTable wallets={named} listId={null} />
          </Panel>
        )}
      </div>
    </>
  );
}
