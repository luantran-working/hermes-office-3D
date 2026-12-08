import { AgentNode, RevenueMetrics } from '../types/hermes';

const PRODUCT_CATALOG = [
  { item: 'Gói Enterprise AI Workspace', price: 1490000 },
  { item: 'Nâng cấp Pro Automation', price: 590000 },
  { item: 'Slot Team Multi-Agent (5 seats)', price: 2250000 },
  { item: 'Tích hợp Discord Bot + CRM', price: 890000 },
  { item: 'Gói API Gateway Managed', price: 1190000 },
  { item: 'Audit & Tối ưu hệ thống', price: 1750000 },
];

export function createInitialRevenue(): RevenueMetrics {
  return {
    todayRevenueVnd: 128450000,
    ordersCompleted: 142,
    conversionRate: 18.4,
    avgTicketVnd: 904577,
    hourlySeries: [4.2, 6.8, 9.1, 11.5, 10.4, 14.8, 18.2, 16.5, 21.4, 24.9],
    recentSales: [
      {
        id: '#ORD-8841',
        item: 'Gói Enterprise AI Workspace',
        amountVnd: 1490000,
        agentName: '#du-an-trinh-phat-iit',
        time: '15:24:10',
      },
      {
        id: '#ORD-8840',
        item: 'Slot Team Multi-Agent (5 seats)',
        amountVnd: 2250000,
        agentName: '#du-an-smart-class-iit',
        time: '15:21:44',
      },
      {
        id: '#ORD-8839',
        item: 'Nâng cấp Pro Automation',
        amountVnd: 590000,
        agentName: 'AI Knowledge Feed',
        time: '15:18:05',
      },
      {
        id: '#ORD-8838',
        item: 'Tích hợp Discord Bot + CRM',
        amountVnd: 890000,
        agentName: '#du-an-noi-bo-iit',
        time: '15:14:32',
      },
    ],
  };
}

export function advanceRevenueTick(
  prev: RevenueMetrics,
  agents: AgentNode[],
  tickCount: number
): RevenueMetrics {
  const activeAgents = agents.filter(
    (a) => a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
  );
  const pool = activeAgents.length > 0 ? activeAgents : agents;
  const chosenAgent =
    pool.length > 0 ? pool[tickCount % pool.length].name : 'Hermes Core';

  const product = PRODUCT_CATALOG[(tickCount * 3 + pool.length) % PRODUCT_CATALOG.length];
  // Scale realism: active agents generate sales more frequently
  const shouldAddOrder = tickCount % (activeAgents.length >= 2 ? 1 : 2) === 0;
  if (!shouldAddOrder) {
    return prev;
  }

  const nextOrders = prev.ordersCompleted + 1;
  const nextRevenue = prev.todayRevenueVnd + product.price;
  const nextSeries = [...prev.hourlySeries];
  nextSeries[nextSeries.length - 1] = Number(
    (nextSeries[nextSeries.length - 1] + product.price / 1_000_000).toFixed(2)
  );

  const nowStr = new Date().toTimeString().slice(0, 8);
  const newSale = {
    id: `#ORD-${8842 + tickCount}`,
    item: product.item,
    amountVnd: product.price,
    agentName: chosenAgent,
    time: nowStr,
  };

  return {
    todayRevenueVnd: nextRevenue,
    ordersCompleted: nextOrders,
    conversionRate: Math.min(28.5, Number((17.8 + activeAgents.length * 0.65).toFixed(1))),
    avgTicketVnd: Math.round(nextRevenue / nextOrders),
    hourlySeries: nextSeries,
    recentSales: [newSale, ...prev.recentSales].slice(0, 8),
  };
}
