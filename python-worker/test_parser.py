import unittest

from parser import analizar_xml


class ComprobanteParserTests(unittest.TestCase):
    def test_authorization_xml_unwraps_cdata_comprobante(self):
        resultado = analizar_xml("""<?xml version="1.0"?>
          <autorizacion>
            <estado>AUTORIZADO</estado>
            <comprobante><![CDATA[<?xml version="1.0"?>
              <factura><infoFactura><importeTotal>5.00</importeTotal></infoFactura></factura>
            ]]></comprobante>
          </autorizacion>
        """)

        self.assertEqual(resultado["tipo"], "FACTURA")
        self.assertEqual(resultado["errores"], [])
        self.assertEqual(resultado["importe_total"], 5)

    def test_credit_note_uses_modification_total(self):
        resultado = analizar_xml("""
          <notaCredito>
            <infoNotaCredito>
              <totalSinImpuestos>10.00</totalSinImpuestos>
              <valorModificacion>10.00</valorModificacion>
              <totalConImpuestos><totalImpuesto>
                <codigo>2</codigo><codigoPorcentaje>0</codigoPorcentaje>
                <baseImponible>10.00</baseImponible><valor>0.00</valor>
              </totalImpuesto></totalConImpuestos>
            </infoNotaCredito>
          </notaCredito>
        """)

        self.assertEqual(resultado["tipo"], "NOTA_CREDITO")
        self.assertEqual(resultado["errores"], [])
        self.assertEqual(resultado["importe_total"], 10)
        self.assertEqual(resultado["subtotal_0"], 10)

    def test_debit_note_reads_its_total_tax_and_reason(self):
        resultado = analizar_xml("""
          <notaDebito>
            <infoNotaDebito>
              <totalSinImpuestos>20.00</totalSinImpuestos>
              <impuestos><impuesto>
                <codigo>2</codigo><codigoPorcentaje>4</codigoPorcentaje>
                <tarifa>15.00</tarifa><baseImponible>20.00</baseImponible>
                <valor>3.00</valor>
              </impuesto></impuestos>
              <valorTotal>23.00</valorTotal>
            </infoNotaDebito>
            <motivos><motivo><razon>Ajuste</razon><valor>23.00</valor></motivo></motivos>
          </notaDebito>
        """)

        self.assertEqual(resultado["tipo"], "NOTA_DEBITO")
        self.assertEqual(resultado["errores"], [])
        self.assertEqual(resultado["importe_total"], 23)
        self.assertEqual(resultado["subtotal_iva"], 20)
        self.assertEqual(resultado["valor_iva"], 3)
        self.assertEqual(resultado["productos"][0]["descripcion"], "Ajuste")
        self.assertEqual(resultado["productos"][0]["subtotal"], 23)

    def test_purchase_liquidation_is_classified_and_analyzed(self):
        resultado = analizar_xml("""
          <liquidacionCompra>
            <infoLiquidacionCompra>
              <totalSinImpuestos>100.00</totalSinImpuestos>
              <totalConImpuestos><totalImpuesto>
                <codigo>2</codigo><codigoPorcentaje>0</codigoPorcentaje>
                <baseImponible>100.00</baseImponible><valor>0.00</valor>
              </totalImpuesto></totalConImpuestos>
              <importeTotal>100.00</importeTotal>
            </infoLiquidacionCompra>
          </liquidacionCompra>
        """)

        self.assertEqual(resultado["tipo"], "LIQUIDACION_COMPRA")
        self.assertEqual(resultado["errores"], [])
        self.assertEqual(resultado["importe_total"], 100)
        self.assertEqual(resultado["subtotal_0"], 100)

    def test_retention_reads_renta_and_vat_retention_elements(self):
        resultado = analizar_xml("""
          <comprobanteRetencion>
            <docsSustento><docSustento><retenciones>
              <retencion><codigo>1</codigo><valorRetenido>2.75</valorRetenido></retencion>
              <retencion><codigo>2</codigo><valorRetenido>10.50</valorRetenido></retencion>
            </retenciones></docSustento></docsSustento>
          </comprobanteRetencion>
        """)

        self.assertEqual(resultado["tipo"], "RETENCION")
        self.assertEqual(resultado["errores"], [])
        self.assertEqual(resultado["retencion_renta"], 2.75)
        self.assertEqual(resultado["retencion_iva"], 10.5)

    def test_product_subtotal_uses_xml_net_amount_and_preserves_rates(self):
        resultado = analizar_xml("""
          <factura><infoFactura>
            <totalConImpuestos><totalImpuesto>
              <codigo>2</codigo><codigoPorcentaje>4</codigoPorcentaje>
              <baseImponible>90.00</baseImponible><valor>13.50</valor>
            </totalImpuesto></totalConImpuestos>
            <importeTotal>103.50</importeTotal>
          </infoFactura><detalles><detalle>
            <descripcion>Producto con descuento</descripcion><cantidad>2</cantidad>
            <precioUnitario>50.00</precioUnitario><descuento>10.00</descuento>
            <precioTotalSinImpuesto>90.00</precioTotalSinImpuesto>
          </detalle></detalles></factura>
        """)

        self.assertEqual(resultado["errores"], [])
        self.assertEqual(resultado["impuestos"][0]["tarifa"], 15)
        self.assertEqual(resultado["productos"][0]["subtotal"], 90)


if __name__ == "__main__":
    unittest.main()
