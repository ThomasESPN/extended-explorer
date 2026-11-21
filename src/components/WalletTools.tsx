import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createList, NAME_MAX, norm, setNickname, toggleInList, useNickname, useWallets } from '../lib/wallets';

export function NicknameEditor({ addr, big, placeholder = 'Add a nickname' }: { addr: string; big?: boolean; placeholder?: string }) {
  const name = useNickname(addr);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) input.current?.select(); }, [editing]);
  const start = () => { setDraft(name || ''); setEditing(true); };
  const save = () => { setNickname(addr, draft); setEditing(false); };

  if (editing) {
    return (
      <input
        ref={input} className={'nick-input' + (big ? ' big' : '')} value={draft} maxLength={NAME_MAX}
        placeholder={placeholder} aria-label="Wallet nickname"
        onChange={e => setDraft(e.target.value)} onBlur={save}
        onKeyDown={e => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }
  return (
    <button type="button" className={'nick-edit' + (big ? ' big' : '') + (name ? '' : ' unnamed')} onClick={start} title={name ? 'Rename' : 'Give this wallet a nickname'}>
      <span>{name || placeholder}</span><i aria-hidden>✎</i>
    </button>
  );
}

export function ListMenu({ addr }: { addr: string }) {
  const { lists } = useWallets();
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const a = norm(addr);
  const inLists = lists.filter(l => l.wallets.includes(a));

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const create = () => {
    if (!newName.trim()) return;
    createList(newName, [addr]);
    setNewName('');
  };

  return (
    <div className="menu" ref={box}>
      <button type="button" className={'btn' + (inLists.length ? ' on' : '')} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {inLists.length ? `★ In ${inLists.length === 1 ? inLists[0].name : inLists.length + ' lists'}` : '☆ Add to list'} <span aria-hidden>▾</span>
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          {lists.length ? (
            <ul>
              {lists.map(l => (
                <li key={l.id}>
                  <label className="check">
                    <input type="checkbox" checked={l.wallets.includes(a)} onChange={() => toggleInList(l.id, addr)} />
                    <span>{l.name}</span>
                    <span className="muted">{l.wallets.length}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="muted menu-note">No list yet. Name one to start it with this wallet.</p>}
          <form className="menu-new" onSubmit={e => { e.preventDefault(); create(); }}>
            <input className="filter" value={newName} maxLength={NAME_MAX} placeholder="New list…" onChange={e => setNewName(e.target.value)} aria-label="New list name" />
            <button className="btn" type="submit" disabled={!newName.trim()}>Create</button>
          </form>
          <Link className="menu-foot" to="/watchlists" onClick={() => setOpen(false)}>Manage watchlists →</Link>
        </div>
      )}
    </div>
  );
}
