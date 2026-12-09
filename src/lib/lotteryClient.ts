import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseAbi,
} from 'viem';
import { baseSepolia } from 'viem/chains';

export const ADDRESSES = {
  usdt: '0x01fb67A00262eee874BC1104403800664c749a7A' as const,
  lotteryCoin: '0xe29F3deb22b67e0C4b3b7830AE514AB6bAa0eAc8' as const,
  lotteryGame: '0x7BcD2f150d64C20717c0ddE8F5326BAFaEd59588' as const,
};

const erc20Abi = parseAbi([
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
]);

const coinAbi = parseAbi([
  'function balanceOf(address account) view returns (uint256)',
  'function buyWithUSDT(uint256 usdtAmount)',
]);

const gameAbi = parseAbi([
  'function roundId() view returns (uint256)',
  'function roundOpen() view returns (bool)',
  'function currentTicketPriceUSDT() view returns (uint256)',
  'function getRoundPlayers(uint256 targetRoundId) view returns (address[])',
  'function startRound()',
  'function buyTicket()',
  'function drawWinners(uint256 winnerCount, uint256 userSeed) returns (address[])',
  'function settleRound(address[] winners)',
]);

export const publicClient = createPublicClient({
  chain: baseSepolia,
  transport: http('https://sepolia.base.org'),
});

export function getBrowserWalletClient() {
  const ethereum = (window as unknown as { ethereum?: Parameters<typeof custom>[0] })
    .ethereum;
  if (!ethereum) {
    throw new Error('브라우저 지갑(MetaMask 등)을 찾을 수 없습니다.');
  }
  return createWalletClient({
    chain: baseSepolia,
    transport: custom(ethereum),
  });
}

export async function readLotteryState(user: `0x${string}`) {
  const [
    usdtBalance,
    usdtForCoinAllowance,
    coinBalance,
    roundId,
    roundOpen,
    ticketPriceUSDT,
  ] = await Promise.all([
    publicClient.readContract({
      address: ADDRESSES.usdt,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [user],
    }),
    publicClient.readContract({
      address: ADDRESSES.usdt,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [user, ADDRESSES.lotteryCoin],
    }),
    publicClient.readContract({
      address: ADDRESSES.lotteryCoin,
      abi: coinAbi,
      functionName: 'balanceOf',
      args: [user],
    }),
    publicClient.readContract({
      address: ADDRESSES.lotteryGame,
      abi: gameAbi,
      functionName: 'roundId',
    }),
    publicClient.readContract({
      address: ADDRESSES.lotteryGame,
      abi: gameAbi,
      functionName: 'roundOpen',
    }),
    publicClient.readContract({
      address: ADDRESSES.lotteryGame,
      abi: gameAbi,
      functionName: 'currentTicketPriceUSDT',
    }),
  ]);

  const players = await publicClient.readContract({
    address: ADDRESSES.lotteryGame,
    abi: gameAbi,
    functionName: 'getRoundPlayers',
    args: [roundId],
  });

  return {
    usdtBalance,
    usdtForCoinAllowance,
    coinBalance,
    roundId,
    roundOpen,
    ticketPriceUSDT,
    players,
  };
}

export async function buyLotteryCoin(
  account: `0x${string}`,
  usdtAmount: bigint,
) {
  const walletClient = getBrowserWalletClient();

  const allowance = await publicClient.readContract({
    address: ADDRESSES.usdt,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [account, ADDRESSES.lotteryCoin],
  });

  if (allowance < usdtAmount) {
    const approveHash = await walletClient.writeContract({
      chain: baseSepolia,
      account,
      address: ADDRESSES.usdt,
      abi: erc20Abi,
      functionName: 'approve',
      args: [ADDRESSES.lotteryCoin, usdtAmount],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });
  }

  const buyHash = await walletClient.writeContract({
    chain: baseSepolia,
    account,
    address: ADDRESSES.lotteryCoin,
    abi: coinAbi,
    functionName: 'buyWithUSDT',
    args: [usdtAmount],
  });
  return publicClient.waitForTransactionReceipt({ hash: buyHash });
}

export async function startNewRound(operator: `0x${string}`) {
  const walletClient = getBrowserWalletClient();

  const hash = await walletClient.writeContract({
    chain: baseSepolia,
    account: operator,
    address: ADDRESSES.lotteryGame,
    abi: gameAbi,
    functionName: 'startRound',
  });
  return publicClient.waitForTransactionReceipt({ hash });
}

export async function buyGameTicket(account: `0x${string}`) {
  const walletClient = getBrowserWalletClient();

  const ticketPrice = await publicClient.readContract({
    address: ADDRESSES.lotteryGame,
    abi: gameAbi,
    functionName: 'currentTicketPriceUSDT',
  });

  const allowance = await publicClient.readContract({
    address: ADDRESSES.usdt,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [account, ADDRESSES.lotteryGame],
  });

  if (allowance < ticketPrice) {
    const approveHash = await walletClient.writeContract({
      chain: baseSepolia,
      account,
      address: ADDRESSES.usdt,
      abi: erc20Abi,
      functionName: 'approve',
      args: [ADDRESSES.lotteryGame, ticketPrice],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });
  }

  const ticketHash = await walletClient.writeContract({
    chain: baseSepolia,
    account,
    address: ADDRESSES.lotteryGame,
    abi: gameAbi,
    functionName: 'buyTicket',
  });
  return publicClient.waitForTransactionReceipt({ hash: ticketHash });
}




  export async function drawAndSettleRound(
  operator: `0x${string}`,
  winnerCount: bigint,
  userSeed: bigint,
  winners?: readonly `0x${string}`[],
) {
  const walletClient = getBrowserWalletClient();

  let resolvedWinners = winners;
  if (!resolvedWinners) {
    const simulated = await publicClient.simulateContract({
      chain: baseSepolia,
      account: operator,
      address: ADDRESSES.lotteryGame,
      abi: gameAbi,
      functionName: 'drawWinners',
      args: [winnerCount, userSeed],
    });
    resolvedWinners = simulated.result;
  }

  const drawHash = await walletClient.writeContract({
    chain: baseSepolia,
    account: operator,
    address: ADDRESSES.lotteryGame,
    abi: gameAbi,
    functionName: 'drawWinners',
    args: [winnerCount, userSeed],
  });
  await publicClient.waitForTransactionReceipt({ hash: drawHash });

  const settleHash = await walletClient.writeContract({
    chain: baseSepolia,
    account: operator,
    address: ADDRESSES.lotteryGame,
    abi: gameAbi,
    functionName: 'settleRound',
    args: [resolvedWinners],
  });
  const receipt = await publicClient.waitForTransactionReceipt({
    hash: settleHash,
  });

  return { receipt, winners: resolvedWinners };
}






