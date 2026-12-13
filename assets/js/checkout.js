// Pure comparisons shared by the checkout and the regression tests.
(function (root) {
    const same = (a, b) => !!a && !!b &&
        ['orderCode','hwid','planCode','appId'].every(k =>
            typeof a[k] === 'string' && a[k].length > 0 && a[k] === b[k]);
    const paid = (expected, response) => !!(response?.success && response.paid === true &&
        same(expected,response.order) && response.order.status === 'COMPLETED' && response.order.key);
    const windowMs = 20 * 60 * 1000;
    const left = (o, now = Date.now()) => Math.max(0, Math.min(windowMs,
        (Number(o?.createdAtUtc) || 0) + windowMs - now));
    function receipt(o) {
        if (!o?.key || o.status !== 'COMPLETED') return;
        const lines = ['FlowEngine PRO • Biên nhận', 'Mã đơn '+o.orderCode,
            o.appName, o.planName, Number(o.price).toLocaleString('vi-VN')+' đ',
            'Đã thanh toán', new Date(o.completedAtUtc || o.createdAtUtc).toLocaleString('vi-VN')];
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));
        link.download = 'FlowEngine-'+o.orderCode+'.txt';
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }
    root.FlowCheckout = {same, paid, left, receipt};
})(globalThis);
