import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { sendAdminNewOrderAlert } from '@/lib/brevo';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;

    const [order, settings] = await Promise.all([
      prisma.order.findUnique({
        where: { id },
        include: { items: true, user: true },
      }),
      prisma.businessSettings.findUnique({ where: { id: 'default-settings' } }),
    ]);

    if (!order) {
      return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });
    }

    let customerEmail = order.user?.email || null;
    if (!customerEmail && order.instructions) {
      const match = order.instructions.match(/\[Email:\s*([^\]]+)\]/);
      if (match) customerEmail = match[1].trim();
    }

    const recipient = settings?.email || process.env.BREVO_ADMIN_EMAIL || 'himalifresh@gmail.com';

    const result = await sendAdminNewOrderAlert({
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerEmail,
      phone: order.phone,
      address: order.address,
      city: order.city,
      pincode: order.pincode,
      totalAmount: order.totalAmount,
      adminEmailOverride: recipient,
      items: order.items,
    });

    if (!result || !result.success) {
      return NextResponse.json(
        { success: false, error: result?.error || 'Failed to send order alert email' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      recipient,
      messageId: result.messageId,
      message: `Order enquiry email sent to ${recipient}`,
    });
  } catch (error: any) {
    console.error('[Resend Order Alert Error]:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to resend order alert email' },
      { status: 500 }
    );
  }
}
