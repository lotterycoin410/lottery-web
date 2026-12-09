
import { useEffect, useState } from 'react';
import { formatUnits } from 'viem';
import { baseSepolia } from 'viem/chains';
import {
  buyGameTicket,
  buyLotteryCoin,
  drawAndSettleRound,
  getBrowserWalletClient,
  readLotteryState,
  startNewRound,
} from './lib/lotteryClient';


function formatTokenAmount(rawValue: bigint | undefined, decimals: number) {
  if (rawValue === undefined) return '-';
  const formatted = formatUnits(rawValue, decimals);
  const num = Number(formatted);
  if (!Number.isFinite(num)) return formatted;
  return num.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

type LotteryState = Awaited<ReturnType<typeof readLotteryState>>;

function formatTxError(err: unknown): string {
  if (err instanceof Error) {
    return err.message.split('\n')[0] || err.message;
  }
  return String(err);
}

export function App() {
  const [account, setAccount] = useState<`0x${string}` | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [state, setState] = useState<LotteryState | null>(null);
  const [usdtInput, setUsdtInput] = useState<string>('1000000');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [winnerCountInput, setWinnerCountInput] = useState<string>('1');
  const [userSeedInput, setUserSeedInput] = useState<string>('12345');
  const [winnersInput, setWinnersInput] = useState<string>('');
  const [myWinStatus, setMyWinStatus] = useState<'won' | 'lost' | null>(null);


  async function refreshState(targetAccount: `0x${string}` | null = account) {
    if (!targetAccount) return;
    const nextState = await readLotteryState(targetAccount);
    setState(nextState);
  }

  async function ensureBaseSepolia() {
    const walletClient = getBrowserWalletClient();
    const currentChainId = await walletClient.getChainId();
    setChainId(currentChainId);
    if (currentChainId !== baseSepolia.id) {
      await walletClient.switchChain({ id: baseSepolia.id });
      setChainId(baseSepolia.id);
    }
  }

  async function handleConnectWallet() {
    setBusyAction('Connecting wallet...');
    setStatusMessage('');
    try {
      const walletClient = getBrowserWalletClient();
      const [addr] = await walletClient.requestAddresses();
      if (!addr) {
        throw new Error('No connected wallet account found.');
      }
      setAccount(addr);
      await ensureBaseSepolia();
      await refreshState(addr);
      setStatusMessage('Wallet connected and state loaded.');
    } catch (err) {
      setStatusMessage(`Error: ${formatTxError(err)}`);
    } finally {
      setBusyAction(null);
    }
  }


async function handleDisconnectWallet() {
    setBusyAction('Disconnecting wallet...');
    setStatusMessage('');
    try {
      const ethereum = (
        window as {
          ethereum?: {
            request?: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
          };
        }
      ).ethereum;

      if (ethereum?.request) {
        try {
          await ethereum.request({
            method: 'wallet_revokePermissions',
            params: [{ eth_accounts: {} }],
          });
        } catch {
          // Some wallets do not support wallet_revokePermissions; proceed with clearing local app state
        }
      }

      setAccount(null);
      setChainId(null);
      setState(null);
      setMyWinStatus(null);
      setStatusMessage('Wallet disconnected.');
    } catch (err) {
      setStatusMessage(`Error: ${formatTxError(err)}`);
    } finally {
      setBusyAction(null);
    }
  }


async function handleStartRound() {
    if (!account) return;
    setBusyAction('Starting new round...');
    setStatusMessage('');
    try {
      await ensureBaseSepolia();
      const receipt = await startNewRound(account);
      await refreshState(account);
      setStatusMessage(`New round started (tx: ${receipt.transactionHash})`);
    } catch (err) {
      setStatusMessage(`Error: ${formatTxError(err)}`);
    } finally {
      setBusyAction(null);
    }
  }


  async function handleBuyCoin() {
    if (!account) return;
    setBusyAction('Buying LotteryCoin...');
    setStatusMessage('');
    try {
      await ensureBaseSepolia();
      const amount = BigInt(usdtInput.trim() || '0');
      if (amount <= 0n) {
        throw new Error('USDT amount must be greater than 0.');
      }
      const receipt = await buyLotteryCoin(account, amount);
      await refreshState(account);
      setStatusMessage(`LotteryCoin purchase confirmed (tx: ${receipt.transactionHash})`);
    } catch (err) {
      setStatusMessage(`Error: ${formatTxError(err)}`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleBuyTicket() {
    if (!account) return;
    setBusyAction('Buying ticket...');
    setStatusMessage('');
    try {
      await ensureBaseSepolia();
      const receipt = await buyGameTicket(account);
      await refreshState(account);
      setStatusMessage(`Ticket purchase confirmed (tx: ${receipt.transactionHash})`);
    } catch (err) {
      setStatusMessage(`Error: ${formatTxError(err)}`);
    } finally {
      setBusyAction(null);
    }
  }

async function handleDrawAndSettle() {
    if (!account) return;
    setBusyAction('Drawing winners and settling round...');
    setStatusMessage('');
    try {
      await ensureBaseSepolia();
      const winnerCount = BigInt(winnerCountInput.trim() || '0');
      const userSeed = BigInt(userSeedInput.trim() || '0');
      if (winnerCount <= 0n) {
        throw new Error('Winner count must be greater than 0.');
      }

      const parsedWinners = winnersInput
        .split(',')
        .map((addr) => addr.trim())
        .filter(Boolean) as `0x${string}`[];


      const { receipt, winners } = await drawAndSettleRound(
        account,
        winnerCount,
        userSeed,
        parsedWinners.length > 0 ? parsedWinners : undefined,
      );

      const isWinner = winners.some(
        (addr) => addr.toLowerCase() === account.toLowerCase(),
      );
      setMyWinStatus(isWinner ? 'won' : 'lost');

      await refreshState(account);
      setStatusMessage(`Round drawn and settled (tx: ${receipt.transactionHash})`);






    } catch (err) {
      setStatusMessage(`Error: ${formatTxError(err)}`);
    } finally {
      setBusyAction(null);
    }
  }

  useEffect(() => {
    if (!account) return;
    refreshState(account).catch((err) => {
      setStatusMessage(`Read error: ${formatTxError(err)}`);
    });
  }, [account]);

  const isWrongNetwork = account !== null && chainId !== null && chainId !== baseSepolia.id;

  return (
    <main style={{ maxWidth: 680, margin: '40px auto', padding: 24, fontFamily: 'sans-serif' }}>
      <h1>LotteryGame (Base Sepolia)</h1>

<div
        style={{
          backgroundColor: '#fff8e6',
          border: '1px solid #f0c36d',
          borderRadius: 8,
          padding: '10px 14px',
          marginBottom: 20,
          fontSize: 14,
        }}
      >
        <strong>Notice:</strong> Wallets may show a phishing or unverified site warning on new
        Vercel or testnet URLs. This DApp runs on <strong>Base Sepolia</strong> testnet—always check
        the URL and transaction details before signing.
      </div>




<section style={{ marginBottom: 20 }}>
        <button onClick={handleConnectWallet} disabled={busyAction !== null}>
          {account ? `Connected: ${account.slice(0, 6)}...${account.slice(-4)}` : 'Connect Wallet'}
        </button>
        {account && (
          <>
            <button
              onClick={() => refreshState(account)}
              disabled={busyAction !== null}
              style={{ marginLeft: 8 }}
            >
              Refresh State
            </button>
            <button
              onClick={handleDisconnectWallet}
              disabled={busyAction !== null}
              style={{ marginLeft: 8 }}
            >
              Disconnect
            </button>
          </>
        )}
        {isWrongNetwork && (
          <p style={{ color: 'crimson' }}>
            Please switch your network to Base Sepolia (84532).
          </p>
        )}
      </section>



      {state && (
        <section
          style={{
            border: '1px solid #ddd',
            borderRadius: 8,
            padding: 16,
            marginBottom: 20,
          }}
        >

<h2>Current State</h2>
<p>Round ID: {state.roundId.toString()}</p>
<p>Round Status: {state.roundOpen ? 'Open' : 'Closed'}</p>
<p>
  Ticket Price:{' '}
  <strong>{formatTokenAmount(state?.ticketPriceUSDT, 6)} USDT</strong>{' '}
  <span style={{ opacity: 0.7, fontSize: '0.9em' }}>
    (raw: {state?.ticketPriceUSDT?.toString() ?? '-'})
  </span>
</p>
<p>
  My USDT Balance:{' '}
  <strong>{formatTokenAmount(state?.usdtBalance, 6)} USDT</strong>{' '}
  <span style={{ opacity: 0.7, fontSize: '0.9em' }}>
    (raw: {state?.usdtBalance?.toString() ?? '-'})
  </span>
</p>
<p>
  My LotteryCoin Balance:{' '}
  <strong>{formatTokenAmount(state?.coinBalance, 18)} LTC</strong>{' '}
  <span style={{ opacity: 0.7, fontSize: '0.9em' }}>
    (raw: {state?.coinBalance?.toString() ?? '-'})
  </span>
</p>
<p>Players in Current Round: {state.players.length}</p>    

{myWinStatus !== null && (
  <p
    style={{
      fontWeight: 'bold',
      color: myWinStatus === 'won' ? '#16a34a' : '#6b7280',
    }}
  >
    {myWinStatus === 'won'
      ? '🎉 You won this round!'
      : 'You did not win this round.'}
  </p>
)}

   

        </section>
      )}

      {account && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="text"
              value={usdtInput}
              onChange={(e) => setUsdtInput(e.target.value)}
              placeholder="USDT raw amount"
              style={{ padding: 8, width: 180 }}
            />
            <button onClick={handleBuyCoin} disabled={busyAction !== null}>
              Buy LotteryCoin with USDT
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={handleStartRound}
              disabled={busyAction !== null || (state ? state.roundOpen : false)}
            >
              Start Round
            </button>

            <button
              onClick={handleBuyTicket}
              disabled={busyAction !== null || (state ? !state.roundOpen : false)}
            >
              Buy Ticket (USDT approve + buyTicket)
            </button>
          </div>
<div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={winnerCountInput}
                onChange={(e) => setWinnerCountInput(e.target.value)}
                placeholder="Winner count"
                style={{ padding: 8, width: 150 }}
              />
              <input
                type="text"
                value={userSeedInput}
                onChange={(e) => setUserSeedInput(e.target.value)}
                placeholder="User seed"
                style={{ padding: 8, width: 170 }}
              />
            </div>

            <input
              type="text"
              value={winnersInput}
              onChange={(e) => setWinnersInput(e.target.value)}
              placeholder="Winners (0x..., 0x...) - leave empty for simulated draw"
              style={{ padding: 8, width: '100%', boxSizing: 'border-box' }}
            />

            <div>
              <button
                onClick={handleDrawAndSettle}
                disabled={busyAction !== null}
              >
                Draw & Settle Round
              </button>
            </div>
          </div>

        </section>
      )}

      {busyAction && <p style={{ marginTop: 16 }}>In progress: {busyAction}</p>}
      {statusMessage && (
        <p style={{ marginTop: 16, wordBreak: 'break-all' }}>{statusMessage}</p>
      )}
    </main>
  );
}

export default App;
