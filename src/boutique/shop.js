// Shopify Ajax cart helpers and money formatting for the virtual boutique.

function groups(value, decimals, thousands, decimal) {
  const [whole, fraction] = value.toFixed(decimals).split('.');
  const withThousands = whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
  return decimals ? `${withThousands}${decimal}${fraction}` : withThousands;
}

/** Formats cents with the shop's money format, e.g. "Rs. {{amount}}". */
export function formatMoney(cents, format) {
  const value = Number(cents || 0) / 100;
  const plain = String(format || '{{amount}}').replace(/<[^>]*>/g, '');
  return plain.replace(/\{\{\s*(\w+)\s*\}\}/, (_, key) => {
    switch (key) {
      case 'amount_no_decimals':
        return groups(value, 0, ',', '.');
      case 'amount_with_comma_separator':
        return groups(value, 2, '.', ',');
      case 'amount_no_decimals_with_comma_separator':
        return groups(value, 0, '.', ',');
      case 'amount_with_apostrophe_separator':
        return groups(value, 2, "'", '.');
      default:
        return groups(value, 2, ',', '.');
    }
  });
}

async function request(url, body) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.description || data.message || response.statusText);
    error.status = response.status;
    throw error;
  }
  return data;
}

export function createCart({ cartUrl, cartAddUrl, cartChangeUrl }) {
  return {
    get: () => request(`${cartUrl}.js`),
    add: (variantId, quantity = 1) => request(`${cartAddUrl}.js`, { items: [{ id: variantId, quantity }] }),
    change: (key, quantity) => request(`${cartChangeUrl}.js`, { id: key, quantity }),
  };
}
