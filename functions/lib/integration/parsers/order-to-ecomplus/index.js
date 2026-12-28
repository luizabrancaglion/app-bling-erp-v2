const { setOrderInvoice } = require('../../utils/order-invoice')

module.exports = (blingOrder, shippingLines, bling, storeId) => new Promise((resolve, reject) => {
  const partialOrder = {}
  if (blingOrder.observacaointerna) {
    partialOrder.staff_notes = blingOrder.observacaointerna
  }
  if (shippingLines && shippingLines.length) {
    const checkTrackingCodes = ({ codigosRastreamento, transporte }) => {
      const isGeneratedFallback = existing => {
        if (!existing) {
          return true
        }
        return existing.code === 'Sem codigo | Consultar no link' ||
          (existing.link && existing.link.startsWith('https://www.melhorrastreio.com.br/rastreio/'))
      }

      const addTrackingCode = (shippingLine, volume) => {
        if (!volume || (!volume.codigoRastreamento && !volume.urlRastreamento)) {
          return
        }
        const existing = shippingLine.tracking_codes && shippingLine.tracking_codes[0]
        if (existing && !isGeneratedFallback(existing)) {
          return
        }
        const tracking = volume.codigoRastreamento
          ? {
            code: String(volume.codigoRastreamento),
            link: volume.urlRastreamento ||
              `https://www.melhorrastreio.com.br/rastreio/${volume.codigoRastreamento}`
          }
          : {
            code: 'Sem codigo | Consultar no link',
            link: volume.urlRastreamento
          }
        if (existing && existing.code === tracking.code && existing.link === tracking.link) {
          return
        }
        shippingLine.tracking_codes = [tracking]
        partialOrder.shipping_lines = shippingLines
      }

      if (transporte && transporte.volumes) {
        const { volumes } = transporte
        for (let i = 0; i < volumes.length && i < shippingLines.length; i++) {
          const volume = volumes[i].volume || volumes[i]
          const shippingLine = shippingLines[i]
          addTrackingCode(shippingLine, volume)
        }
      }

      if (codigosRastreamento) {
        addTrackingCode(shippingLines[0], codigosRastreamento[0] || codigosRastreamento)
      }
    }
    checkTrackingCodes(blingOrder)

    return setOrderInvoice(blingOrder, shippingLines[0], bling, storeId)
      .then(isChanged => {
        if (isChanged) {
          partialOrder.shipping_lines = shippingLines
        }
        resolve(partialOrder)
      })
      .catch(reject)
  }

  resolve(partialOrder)
})
