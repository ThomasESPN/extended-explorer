import { useMemo, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { micro, useAssets, useSummary, useTotals, type Totals } from '../api/explorer';
import { ChangeTable, SettlementTable, StatusBanner } from '../components/shared';
import { TimeChart, type Series } from '../components/TimeChart';
import { ErrorBox, Hex, KV, Loading, PageHead, Panel, PosLink, RangeTabs, Stat } from '../components/ui';
import { ago, hexOf, int, num, thin, time, usd } from '../lib/format';
import { C, SERIES } from '../lib/theme';

function ImportCard({ imp }: { imp: any }) {
  if (!imp) return <div className="muted">–</div>;
  return (
    <KV rows={[
      ['Mode', typeof imp.mode === 'string' ? imp.mode : JSON.stringify(imp.mode)],
      ['Source block', imp.source_block_number ? int(imp.source_block_number) : '–'],
      ['Source block hash', <Hex v={hexOf(imp.source_block_hash)} />],
      ['Source contract', <Hex v={hexOf(imp.source_contract)} />],
      ['Manifest hash', <Hex v={hexOf(imp.manifest_hash)} />],
      ['Imported', `${int(imp.imported_positions)} / ${int(imp.expected_positions)} positions · ${imp.imported_assets} / ${imp.expected_assets} assets`],
    ]} />
  );
}

export default function Protocol() {
  const [params, setParams] = useSearchParams();
  const since = +(params.get('since') || 604800);
  const sum = useSummary();
  const tot = useTotals(since);
  const { data: as } = useAssets();

  const charts = useMemo(() => {
    const rows = tot.data || [];
    const s = (name: string, f: (x: Totals) => number | null, color = C.s1, kind?: Series['kind']): Series => ({
      name, color, kind,
      points: thin(rows.map(r => [r.t, f(r.data)] as [number, number | null]).filter(p => p[1] != null && isFinite(p[1] as number)) as [number, number][]),
    });
    return {
      oi: s('Open interest', x => micro(x.open_interest)),
      tv: s('Equity', x => micro(x.total_value), C.s2),
      ins: s('Insurance fund', x => (x.insurance_tv == null ? null : micro(x.insurance_tv)), C.s3),
      open: s('Open', x => x.open, C.s4, 'step'),
      vault: s('Vault', x => micro(x.vault_tv), C.s1),
      fees: s('Fees', x => micro(x.fee_tv), C.s3),
      risk: [s('Liquidatable', x => x.liquidatable, C.down, 'step'), s('Deleveragable', x => x.deleveragable, SERIES[4], 'step')],
    };
  }, [tot.data]);

  if (sum.isError) return <ErrorBox error={sum.error} />;
  if (!sum.data) return <Loading label="Loading protocol state" />;
  const d = sum.data, t = d.totals, latest = d.latest, sys = d.system;
  const custody = Object.entries(d.status.custody || {});

  return (
    <>
      <PageHead title="Protocol state" sub={<>Live state of the ZK-settled perpetuals engine, rebuilt only from the state diffs published on Arc. <Link to="/verify">How to check this yourself.</Link></>} />
      <StatusBanner d={d} />
      <div className="statstrip">
        <Stat big label="Open interest (long side)" value={usd(micro(t.open_interest))} note={latest ? `as of settlement #${latest.idx}, ${ago(latest.t)}` : 'no settlements yet'} />
        <Stat label="Account equity" value={usd(micro(t.total_value))} note="sum of position total value" />
        <Stat label="Insurance fund" value={usd(micro(t.insurance_tv))} note="position #1 total value" />
        <Stat label="Positions" value={int(d.positions)} note={`${int(t.funded)} funded · ${int(t.open)} open`} />
        <Stat label="At risk" value={<Link to="/risk">{t.liquidatable + t.deleveragable}</Link>} note={`${t.liquidatable} liquidatable · ${t.deleveragable} deleveragable`} />
        <Stat label="Settlements" value={latest ? int(latest.idx + 1) : '0'} note={latest ? `last ${ago(latest.block_time)} on chain` : ''} />
        <Stat label="Custody" value={d.status.custody_active ? 'Active' : 'Not active'} note={d.status.custody_active ? 'treasury holds collateral' : 'balances still bridged from Starknet'} />
        <Stat label="Fees collected" value={usd(micro(t.fee_tv))} note="fee position total value" />
      </div>

      <div className="row-between mt">
        <h2>History</h2>
        <RangeTabs value={since} onChange={s => setParams(s === 604800 ? {} : { since: String(s) }, { replace: true })} />
      </div>
      {tot.isError ? <ErrorBox error={tot.error} /> : !tot.data ? <Loading /> : (
        <div className="grid2">
          <Panel title="Open interest" sub="Long-side notional, USD"><TimeChart zero series={[charts.oi]} fmt={usd} /></Panel>
          <Panel title="Account equity" sub="Sum of all position total value, USD"><TimeChart series={[charts.tv]} fmt={usd} /></Panel>
          <Panel title="Insurance fund" sub="Total value of position #1, USD"><TimeChart series={[charts.ins]} fmt={usd} /></Panel>
          <Panel title="Open positions" sub="Positions with synthetic exposure"><TimeChart zero series={[charts.open]} fmt={v => num(v, 0)} /></Panel>
          <Panel title="Vault value" sub="Total value of the vault position, USD"><TimeChart series={[charts.vault]} fmt={usd} /></Panel>
          <Panel title="Positions at risk" sub="Liquidatable and deleveragable positions per settlement"><TimeChart zero series={charts.risk} fmt={v => num(v, 0)} /></Panel>
        </div>
      )}

      <h2>Latest settlements</h2>
      <Panel pad={false}><SettlementTable rows={d.recent} /></Panel>
      <h2>Recent configuration changes</h2>
      <Panel pad={false}><ChangeTable rows={d.recent_changes} /></Panel>

      <h2>Protocol</h2>
      <div className="grid2">
        <Panel title="Clocks and governance">
          <KV rows={[
            ['Engine time', time(sys.timestamp)],
            ['Exchange time', time(sys.exchange_time)],
            ['Last funding tick', time(sys.last_funding_ts)],
            ['Max funding interval', sys.max_funding_interval + ' s'],
            ['Max price age', sys.max_price_interval + ' s'],
            ['Governance signer', <Hex v={sys.governance.address} full />],
            ['Governance nonce', sys.governance.nonce],
            ['Chain / contract', <code>{sys.governance.chain_id + ' / ' + sys.governance.verifying_contract}</code>],
            ['Settlement contract', <Hex v={d.status.contract} full />],
            ['Markets', `${sys.registered_assets} registered · ${sys.active_synthetics} active synthetics`],
          ]} />
        </Panel>
        <Panel title="Vault">
          {sys.vault.position_id || sys.vault.asset_ordinal ? (
            <KV rows={[
              ['Vault position', <PosLink id={sys.vault.position_id} />],
              ['Total value', usd(micro(t.vault_tv))],
              ['Share supply', num(sys.vault.total_shares, 0)],
              ['Value per share', t.vault_tv && sys.vault.total_shares ? '$' + (+t.vault_tv / sys.vault.total_shares).toFixed(6) : '–'],
              ['Daily loss limit', sys.vault.limit_percent + '%'],
              ['Last TV check', time(sys.vault.last_tv_check_ts)],
            ]} />
          ) : <div className="muted">No vault configured.</div>}
        </Panel>
        <Panel title="Migration from Starknet"><ImportCard imp={sys.import} /></Panel>
        <Panel title="Indexer">
          <KV rows={[
            ['Chain head', int(d.status.chain_head)],
            ['Scanned to', int(d.status.cursor)],
            ['Unlabelled slots', d.unlabelled + (d.unlabelled ? ' (decoder does not recognise these addresses)' : '')],
            ['Last error', d.status.last_error || 'none'],
          ]} />
        </Panel>
        {custody.length > 0 && (
          <Panel title="Custody and collateral" sub="Treasury custody balances versus collateral the positions hold, in asset units">
            <KV rows={[
              ['Treasury', <Hex v={d.status.treasury} full />],
              ...custody.map(([o, raw]) => {
                const a = as?.[+o];
                const res = a?.resolution || 1;
                const held = t.collateral?.[o];
                return [
                  a ? <Link to={'/market/' + o}>{a.name}</Link> : 'asset ' + o,
                  <span className="mono">{num(+raw / res)} <span className="muted">custody</span>{held != null && <> · {num(+held / res)} <span className="muted">in positions</span></>}</span>,
                ] as [ReactNode, ReactNode];
              }),
            ]} />
          </Panel>
        )}
      </div>
    </>
  );
}
