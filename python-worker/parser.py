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
    """Convierte cualquier XML del SRI a un dict de Python, sin asumir estructura fija."""
    return xmltodict.parse(xml_string, dict_constructor=dict)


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

    base = _a_decimal(buscar_uno(bloque, 'baseImponible'))
    valor = _a_decimal(buscar_uno(bloque, 'valor'))
    if base and valor and valor > 0:
        return round(valor / base * 100, 2)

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


def _contenido_comprobante(xml_json: dict) -> dict:
    if not isinstance(xml_json, dict) or not xml_json:
        return {}
    contenido = next(iter(xml_json.values()))
    return contenido if isinstance(contenido, dict) else {}


def _bloques_impuesto(xml_json: dict) -> List[Any]:
    contenido = _contenido_comprobante(xml_json)
    total_con_impuestos = buscar_uno(contenido, 'totalConImpuestos')
    if total_con_impuestos is not None:
        bloques = buscar_todos(total_con_impuestos, 'totalImpuesto')
        if bloques:
            return bloques

    nota_debito = contenido.get('infoNotaDebito')
    impuestos = nota_debito.get('impuestos') if isinstance(nota_debito, dict) else None
    if impuestos is None:
        return []
    return buscar_todos(impuestos, 'impuesto')


def _tipo_comprobante(xml_json: dict) -> str:
    raiz = next(iter(xml_json), '').split(':')[-1]
    return {
        'factura': 'FACTURA',
        'notaCredito': 'NOTA_CREDITO',
        'notaDebito': 'NOTA_DEBITO',
        'liquidacionCompra': 'LIQUIDACION_COMPRA',
        'comprobanteRetencion': 'RETENCION',
        'guiaRemision': 'GUIA_REMISION',
    }.get(raiz, 'FACTURA')


def es_retencion(xml_json: dict) -> bool:
    return _tipo_comprobante(xml_json) == 'RETENCION'


def analizar_factura(xml_json: dict) -> dict:
    """Extrae totales, impuestos y conceptos de comprobantes de compra."""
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
        motivos = buscar_todos(contenido, 'motivo')
        for motivo in motivos:
            razon = buscar_uno(motivo, 'razon')
            valor = _a_decimal(buscar_uno(motivo, 'valor'))
            if razon is not None:
                productos.append({
                    'descripcion': str(razon).strip(),
                    'cantidad': None,
                    'precio_unitario': None,
                    'subtotal': valor,
                })

    signo = -1 if tipo == 'NOTA_CREDITO' else 1
    return {
        'importe_total': round(importe_total * signo, 2) if importe_total is not None else None,
        'subtotal_0': round(subtotal_0 * signo, 2),
        'subtotal_iva': round(subtotal_iva * signo, 2),
        'valor_iva': round(valor_iva * signo, 2),
        'retencion_renta': 0.0,
        'retencion_iva': 0.0,
        'impuestos': [
            {
                'tarifa': tarifa,
                'base_imponible': round(valores['base_imponible'] * signo, 2),
                'valor': round(valores['valor'] * signo, 2),
            }
            for tarifa, valores in sorted(impuestos_por_tarifa.items())
        ],
        'productos': [
            {**producto, 'subtotal': round(producto['subtotal'] * signo, 2)
             if producto['subtotal'] is not None else None}
            for producto in productos
        ],
        'errores': errores,
    }


def analizar_retencion(xml_json: dict) -> dict:
    errores: List[str] = []
    retencion_renta = 0.0
    retencion_iva = 0.0

    contenido = _contenido_comprobante(xml_json)
    bloques = buscar_todos(contenido, 'retencion')
    if not bloques:
        bloques = buscar_todos(contenido, 'impuesto')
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
