"""
Parser dinámico de comprobantes del SRI.

Principio de diseño: NUNCA asumimos una ruta fija dentro del XML (nada de
xml.find('a/b/c')). En vez de eso, convertimos el XML completo a un dict de
Python y buscamos los tags que necesitamos RECURSIVAMENTE, sin importar en
qué nivel de anidamiento estén ni cómo cambie la estructura entre versiones
de esquema del SRI (1.0, 1.1, 2.0, 2.1, notas de crédito, retenciones, etc).

Esto es lo que hace que el sistema sea "dinámico sin importar cuántas veces
cambie la estructura del XML": si el SRI mueve un tag de lugar, lo seguimos
encontrando. Si el SRI agrega un tag nuevo que no usamos, simplemente lo
ignoramos (queda igual guardado en xml_parseado para consulta posterior).
"""

from typing import Any, Optional, List
import xmltodict


def xml_a_json_dinamico(xml_string: str) -> dict:
    """Parsea XML SRI y extrae el comprobante si viene en una autorización/CDATA."""
    contenido = xml_string.strip()
    for _ in range(3):
        if contenido.startswith('<![CDATA[') and contenido.endswith(']]>'):
            contenido = contenido[9:-3].strip()

        resultado = xmltodict.parse(contenido, dict_constructor=dict)
        if not isinstance(resultado, dict) or not resultado:
            return resultado

        raiz = next(iter(resultado)).split(':')[-1]
        if raiz != 'autorizacion':
            return resultado

        autorizacion = resultado[raiz]
        comprobante = autorizacion.get('comprobante') if isinstance(autorizacion, dict) else None
        if isinstance(comprobante, list):
            comprobante = next((item for item in comprobante if isinstance(item, str) and item.strip()), None)
        if not isinstance(comprobante, str) or not comprobante.strip():
            return resultado
        contenido = comprobante.strip()

    return xmltodict.parse(contenido, dict_constructor=dict)


def buscar_todos(nodo: Any, tag: str) -> List[Any]:
    """Busca recursivamente TODAS las apariciones de un tag en cualquier nivel."""
    encontrados: List[Any] = []
    if isinstance(nodo, dict):
        for clave, valor in nodo.items():
            clave_limpia = clave.split(':')[-1]  # ignora prefijos de namespace, ej. "ec:importeTotal"
            if clave_limpia == tag:
                encontrados.extend(valor if isinstance(valor, list) else [valor])
            encontrados.extend(buscar_todos(valor, tag))
    elif isinstance(nodo, list):
        for item in nodo:
            encontrados.extend(buscar_todos(item, tag))
    return encontrados


def buscar_uno(nodo: Any, tag: str) -> Optional[Any]:
    resultados = buscar_todos(nodo, tag)
    return resultados[0] if resultados else None


def _a_decimal(valor) -> Optional[float]:
    """Convierte a float. Devuelve None explícito (nunca 0 silencioso) si falla,
    para que un error de parseo NUNCA se disfrace de un total en cero."""
    if valor is None:
        return None
    try:
        return float(str(valor).replace(',', '.'))
    except (TypeError, ValueError):
        return None


def _tarifa_impuesto(bloque: Any) -> float:
    """Obtiene la tarifa publicada por el SRI y usa el código como respaldo."""
    tarifa = _a_decimal(buscar_uno(bloque, 'tarifa'))
    if tarifa is not None:
        return tarifa

    codigo = str(buscar_uno(bloque, 'codigoPorcentaje') or '').strip()
    tarifas_por_codigo = {
        '0': 0.0,
        '2': 12.0,
        '3': 14.0,
        '4': 15.0,
        '5': 5.0,
        '6': 0.0,
        '7': 0.0,
        '8': 0.0,
    }
    return tarifas_por_codigo.get(codigo, 0.0)


def _raiz_comprobante(xml_json: dict) -> str:
    return next(iter(xml_json), '').split(':')[-1]


def _contenido_comprobante(xml_json: dict) -> dict:
    if not isinstance(xml_json, dict) or not xml_json:
        return {}
    contenido = next(iter(xml_json.values()))
    return contenido if isinstance(contenido, dict) else {}


def _tipo_comprobante(xml_json: dict) -> str:
    tipos = {
        'factura': 'FACTURA',
        'notaCredito': 'NOTA_CREDITO',
        'notaDebito': 'NOTA_DEBITO',
        'liquidacionCompra': 'LIQUIDACION_COMPRA',
        'comprobanteRetencion': 'RETENCION',
        'guiaRemision': 'GUIA_REMISION',
    }
    return tipos.get(_raiz_comprobante(xml_json), 'FACTURA')


def _bloques_impuesto(xml_json: dict) -> List[Any]:
    contenido = _contenido_comprobante(xml_json)
    seccion_nombre = {
        'FACTURA': 'infoFactura',
        'NOTA_CREDITO': 'infoNotaCredito',
        'NOTA_DEBITO': 'infoNotaDebito',
        'LIQUIDACION_COMPRA': 'infoLiquidacionCompra',
    }.get(_tipo_comprobante(xml_json))
    seccion = contenido.get(seccion_nombre, {}) if seccion_nombre else {}
    if not isinstance(seccion, dict):
        return []

    total_con_impuestos = seccion.get('totalConImpuestos')
    if total_con_impuestos is not None:
        return buscar_todos(total_con_impuestos, 'totalImpuesto')
    impuestos = seccion.get('impuestos')
    return buscar_todos(impuestos, 'impuesto') if impuestos is not None else []


def es_retencion(xml_json: dict) -> bool:
    return _tipo_comprobante(xml_json) == 'RETENCION'


def analizar_factura(xml_json: dict) -> dict:
    """Extrae totales de facturas, notas y liquidaciones de compra."""
    errores: List[str] = []
    contenido = _contenido_comprobante(xml_json)
    tipo = _tipo_comprobante(xml_json)
    seccion_nombre = {
        'FACTURA': 'infoFactura',
        'NOTA_CREDITO': 'infoNotaCredito',
        'NOTA_DEBITO': 'infoNotaDebito',
        'LIQUIDACION_COMPRA': 'infoLiquidacionCompra',
    }.get(tipo)
    seccion = contenido.get(seccion_nombre, {}) if seccion_nombre else {}
    if not isinstance(seccion, dict):
        seccion = {}

    total_tag = {
        'NOTA_CREDITO': 'valorModificacion',
        'NOTA_DEBITO': 'valorTotal',
    }.get(tipo, 'importeTotal')
    importe_total = _a_decimal(buscar_uno(seccion, total_tag))
    if importe_total is None:
        errores.append(f'{total_tag} no encontrado o inválido')

    subtotal_0 = 0.0
    subtotal_iva = 0.0
    valor_iva = 0.0
    impuestos_por_tarifa = {}

    bloques_impuesto = _bloques_impuesto(xml_json)
    for bloque in bloques_impuesto:
        base = _a_decimal(buscar_uno(bloque, 'baseImponible')) or 0.0
        val = _a_decimal(buscar_uno(bloque, 'valor')) or 0.0
        tarifa = _tarifa_impuesto(bloque)
        acumulado = impuestos_por_tarifa.setdefault(tarifa, {'base_imponible': 0.0, 'valor': 0.0})
        acumulado['base_imponible'] += base
        acumulado['valor'] += val
        if tarifa > 0:
            subtotal_iva += base
            valor_iva += val
        else:
            subtotal_0 += base

    productos = []
    detalles = buscar_todos(xml_json, 'detalle')
    for d in detalles:
        desc = buscar_uno(d, 'descripcion')
        cant = _a_decimal(buscar_uno(d, 'cantidad'))
        precio = _a_decimal(buscar_uno(d, 'precioUnitario'))
        if desc is not None:
            subtotal = _a_decimal(buscar_uno(d, 'precioTotalSinImpuesto'))
            if subtotal is None and cant is not None and precio is not None:
                subtotal = round(cant * precio, 2)
            productos.append({
                'descripcion': str(desc).strip(),
                'cantidad': cant,
                'precio_unitario': precio,
                'subtotal': subtotal,
            })
    if tipo == 'NOTA_DEBITO' and not productos:
        for motivo in buscar_todos(contenido, 'motivo'):
            razon = buscar_uno(motivo, 'razon')
            valor = _a_decimal(buscar_uno(motivo, 'valor'))
            if razon is not None:
                productos.append({
                    'descripcion': str(razon).strip(),
                    'cantidad': None,
                    'precio_unitario': None,
                    'subtotal': valor,
                })

    return {
        'importe_total': importe_total,
        'subtotal_0': round(subtotal_0, 2),
        'subtotal_iva': round(subtotal_iva, 2),
        'valor_iva': round(valor_iva, 2),
        'retencion_renta': 0.0,
        'retencion_iva': 0.0,
        'impuestos': [
            {
                'tarifa': tarifa,
                'base_imponible': round(valores['base_imponible'], 2),
                'valor': round(valores['valor'], 2),
            }
            for tarifa, valores in sorted(impuestos_por_tarifa.items())
        ],
        'productos': productos,
        'errores': errores,
    }


def analizar_retencion(xml_json: dict) -> dict:
    errores: List[str] = []
    retencion_renta = 0.0
    retencion_iva = 0.0

    contenido = _contenido_comprobante(xml_json)
    bloques = buscar_todos(contenido, 'retencion')
    if not bloques:
        bloques = [
            bloque
            for bloque in buscar_todos(contenido, 'impuesto')
            if buscar_uno(bloque, 'valorRetenido') is not None
        ]
    for bloque in bloques:
        codigo = buscar_uno(bloque, 'codigo')
        valor = _a_decimal(buscar_uno(bloque, 'valorRetenido')) or 0.0
        if codigo == '1':
            retencion_renta += valor
        elif codigo == '2':
            retencion_iva += valor

    if not bloques:
        errores.append('No se encontraron bloques <impuesto> en la retención')

    return {
        'importe_total': None,
        'subtotal_0': 0.0,
        'subtotal_iva': 0.0,
        'valor_iva': 0.0,
        'retencion_renta': round(retencion_renta, 2),
        'retencion_iva': round(retencion_iva, 2),
        'impuestos': [],
        'productos': [],
        'errores': errores,
    }


def analizar_xml(xml_string: str) -> dict:
    """Punto de entrada único: detecta el tipo de comprobante y lo analiza,
    sin importar la versión de esquema del XML."""
    xml_json = xml_a_json_dinamico(xml_string)
    tipo = _tipo_comprobante(xml_json)
    resultado = analizar_retencion(xml_json) if tipo == 'RETENCION' else analizar_factura(xml_json)
    resultado['tipo'] = tipo
    resultado['xml_parseado'] = xml_json
    return resultado
