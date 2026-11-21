import { Link } from 'react-router-dom';
import { useArena, useAtRisk } from '../api/explorer';
import { DataTable, ErrorBox, Fuse, Loading, PageHead, Panel, PosLink, Side } from '../components/ui';
import { num, ticker, usd } from '../lib/format';

export default function Risk() {
  const q = useAtRisk();
  const arena = useArena();
  return (
    <>
      <PageHead title="Positions at risk" sub="Positions whose total value is below total risk (liquidatable) or negative (deleveragable), at the prices proven in the latest settlement." />
      {q.isError ? <ErrorBox error={q.error} /> : !q.data ? <Loading /> : (
        <Panel pad={false}>
          <DataTable
            rows={q.data}
            empty="No position is below its maintenance requirement."
            cols={[
              { label: 'Position', get: r => r.position, render: r => <PosLink id={r.position} /> },
              { label: 'State', get: r => r.state, render: r => <span className={'pill ' + r.state}>{r.state}</span> },
              { label: 'Total value', num: true, get: r => r.total_value_usd, render: r => usd(r.total_value_usd) },
              { label: 'Total risk', num: true, get: r => r.total_risk_usd, render: r => usd(r.total_risk_usd) },
            ]}
          />
        </Panel>
      )}
      {arena.data && (
        <>
          <h2>Closest to the edge</h2>
          <p className="sub">Accounts worth over $1,000, ranked by the adverse move that would liquidate them.</p>
          <Panel pad={false}>
            <DataTable
              rows={arena.data.edge}
              cols={[
                { label: 'Position', get: r => r.position, render: r => <PosLink id={r.position} /> },
                { label: 'Biggest bet', get: r => r.top?.name, render: r => r.top ? <><Side side={r.top.side} /> {num(r.top.size)} <Link to={'/market/' + r.top.asset}>{ticker(r.top.name)}</Link></> : '–' },
                { label: 'Exposure', num: true, get: r => r.exposure_usd, render: r => usd(r.exposure_usd) },
                { label: 'Equity', num: true, get: r => r.total_value_usd, render: r => usd(r.total_value_usd) },
                { label: 'Leverage', num: true, get: r => r.leverage, render: r => r.leverage.toFixed(1) + '×' },
                { label: 'Cushion', num: true, get: r => r.cushion, render: r => <span className="heat"><Fuse c={r.cushion} /><span className="mono">{(r.cushion * 100).toFixed(1)}%</span></span> },
              ]}
            />
          </Panel>
        </>
      )}
    </>
  );
}
