interface OrderEmailItem {
  quantity: number;
  price: number;
  product: {
    name: string;
  };
}

interface OrderEmailData {
  orderNumber: number;
  total: number;
  user: {
    name: string;
  };
  items: OrderEmailItem[];
}

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Monta o HTML do e-mail de confirmação de pedido com a lista de itens, valores unitários e total.
 */
export function buildOrderConfirmationEmail(order: OrderEmailData): string {
  const rows = order.items
    .map((item) => {
      const subtotal = item.price * item.quantity;
      return `
        <tr>
          <td style="padding: 12px 8px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-size: 14px;">
            ${escapeHtml(item.product.name)}
          </td>
          <td style="padding: 12px 8px; border-bottom: 1px solid #e2e8f0; color: #475569; font-size: 14px; text-align: center;">
            ${item.quantity}x
          </td>
          <td style="padding: 12px 8px; border-bottom: 1px solid #e2e8f0; color: #475569; font-size: 14px; text-align: right;">
            ${formatBRL(item.price)}
          </td>
          <td style="padding: 12px 8px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-size: 14px; font-weight: 600; text-align: right;">
            ${formatBRL(subtotal)}
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc; padding: 32px 16px;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden;">
        <div style="background-color: #4f46e5; padding: 24px 32px; color: #ffffff;">
          <h1 style="margin: 0; font-size: 22px; font-weight: 700;">E-Shop.</h1>
          <p style="margin: 6px 0 0; font-size: 14px; color: #e0e7ff;">
            Pedido #${order.orderNumber} confirmado
          </p>
        </div>

        <div style="padding: 28px 32px;">
          <p style="margin: 0 0 16px; color: #334155; font-size: 15px; line-height: 1.5;">
            Olá, <strong>${escapeHtml(order.user.name)}</strong>! Seu pagamento foi aprovado e seu pedido já foi registrado.
          </p>

          <table style="width: 100%; border-collapse: collapse; margin-top: 16px;">
            <thead>
              <tr style="background-color: #f1f5f9;">
                <th style="padding: 10px 8px; text-align: left; font-size: 12px; text-transform: uppercase; color: #64748b;">Produto</th>
                <th style="padding: 10px 8px; text-align: center; font-size: 12px; text-transform: uppercase; color: #64748b;">Qtd</th>
                <th style="padding: 10px 8px; text-align: right; font-size: 12px; text-transform: uppercase; color: #64748b;">Unitário</th>
                <th style="padding: 10px 8px; text-align: right; font-size: 12px; text-transform: uppercase; color: #64748b;">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3" style="padding: 16px 8px 4px; text-align: right; font-size: 15px; font-weight: 600; color: #334155;">
                  Total
                </td>
                <td style="padding: 16px 8px 4px; text-align: right; font-size: 18px; font-weight: 700; color: #4f46e5;">
                  ${formatBRL(order.total)}
                </td>
              </tr>
            </tfoot>
          </table>

          <p style="margin: 24px 0 0; font-size: 12px; color: #64748b;">
            Este é um e-mail automático de demonstração da E-Shop (pagamento em modo teste Stripe).
          </p>
        </div>
      </div>
    </div>
  `;
}
