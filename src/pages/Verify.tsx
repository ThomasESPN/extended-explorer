import { useSummary } from '../api/explorer';
import { PageHead, Panel } from '../components/ui';

export default function Verify() {
  const { data } = useSummary();
  const contract = data?.status.contract || '<settlement-contract>';
  return (
    <>
      <PageHead title="Verify it yourself" />
      <Panel>
        <p>This explorer trusts nothing but the chain. For every settlement it reads the state diff from postStateDiff calldata, applies it, rebuilds the Poseidon2 Patricia tree and checks the result against the state root committed in the settle journal, which the SP1 proof binds. If any root disagrees it halts rather than show unproven data.</p>
        <p>What the data includes: every position's balances and owner key, every market's configuration, oracle price and funding index, and protocol clocks and governance settings, as of each settlement. What it does not include: individual trades and fills. A settlement nets every transaction in its window into one state diff, and only the root of the fill registry is published.</p>
        <p className="muted">This interface adds live prices, order books and trades from the public Extended API. Those figures are labelled “live” and are not part of the proven state.</p>
        <h3>Rebuild the whole state</h3>
        <pre className="block">{`cargo run --release -p perp-reconstruct -- \\\n  --rpc-url $ARC_RPC --settlement-address ${contract}`}</pre>
        <h3>Run the indexer</h3>
        <pre className="block">{`cargo run --release -p perp-explorer -- serve \\\n  --rpc-url $ARC_RPC --settlement-address ${contract} --db explorer.sqlite`}</pre>
        <h3>Check one position</h3>
        <p>Download a membership proof from the position page, then:</p>
        <pre className="block">{`cargo run --release -p perp-explorer -- verify position-ID-proof.json \\\n  --rpc-url $ARC_RPC --settlement-address ${contract}`}</pre>
        <p>Source: the perps-zkp-public repository (perp-reconstruct and perp-explorer crates).</p>
      </Panel>
    </>
  );
}
