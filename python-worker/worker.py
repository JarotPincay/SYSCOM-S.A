"""
Worker de análisis SRI.

Hace polling sobre facturas_sri en estado PENDIENTE_ANALISIS, las analiza con
parser.py (dinámico, sin XPath fijo), y escribe los resultados en
facturas_totales / facturas_detalle. Python es la ÚNICA fuente de verdad para
el cálculo tributario: la Edge Function de ingesta NO calcula nada.

Uso:
    export SUPABASE_URL=...
    export SUPABASE_SERVICE_ROLE_KEY=...
    python worker.py
"""

import os
import time
import logging

from supabase import create_client, Client

from parser import analizar_xml

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
logger = logging.getLogger('worker')

SUPABASE_URL = os.environ['SUPABASE_URL']
SUPABASE_SERVICE_ROLE_KEY = os.environ['SUPABASE_SERVICE_ROLE_KEY']
INTERVALO_SEGUNDOS = int(os.environ.get('WORKER_INTERVALO_SEGUNDOS', '15'))
MAX_INTENTOS = 3
TAMANO_LOTE = 50

supabase: Client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)


def procesar_pendientes() -> int:
    respuesta = (
        supabase.table('facturas_sri')
        .select('id, clave_acceso, xml_original, intentos_analisis')
        .eq('estado_analisis', 'PENDIENTE_ANALISIS')
        .lt('intentos_analisis', MAX_INTENTOS)
        .limit(TAMANO_LOTE)
        .execute()
    )

    pendientes = respuesta.data or []
    if not pendientes:
        return 0

    logger.info(f'Procesando {len(pendientes)} facturas pendientes...')
    for factura in pendientes:
        procesar_una(factura)

    return len(pendientes)


def procesar_una(factura: dict) -> None:
    factura_id = factura['id']
    xml_original = factura['xml_original']

    if not xml_original:
        supabase.table('facturas_sri').update({
            'estado_analisis': 'ERROR_PARSEO',
            'motivo_fallo': 'Sin XML original para analizar',
        }).eq('id', factura_id).execute()
        return

    try:
        resultado = analizar_xml(xml_original)

        if resultado['errores']:
            _marcar_error(factura_id, factura['intentos_analisis'], '; '.join(resultado['errores']))
            return

        supabase.table('facturas_totales').upsert({
            'factura_id': factura_id,
            'retencion_renta': resultado['retencion_renta'],
            'retencion_iva': resultado['retencion_iva'],
            'importe_total': resultado['importe_total'] or 0,
        }).execute()

        supabase.table('facturas_impuestos').delete().eq('factura_id', factura_id).execute()
        if resultado['impuestos']:
            filas_impuestos = [{**impuesto, 'factura_id': factura_id} for impuesto in resultado['impuestos']]
            supabase.table('facturas_impuestos').insert(filas_impuestos).execute()

        if resultado['productos']:
            supabase.table('facturas_detalle').delete().eq('factura_id', factura_id).execute()
            filas = [{**p, 'factura_id': factura_id} for p in resultado['productos']]
            supabase.table('facturas_detalle').insert(filas).execute()

        supabase.table('facturas_sri').update({
            'tipo_comprobante': resultado['tipo'],
            'xml_parseado': resultado['xml_parseado'],
            'estado_analisis': 'ANALIZADO',
            'motivo_fallo': None,
        }).eq('id', factura_id).execute()

        logger.info(f'Factura {factura_id} analizada correctamente ({resultado["tipo"]})')

    except Exception as e:  # noqa: BLE001 - se registra el detalle abajo
        logger.exception(f'Error analizando factura {factura_id}')
        _marcar_error(factura_id, factura['intentos_analisis'], str(e))


def _marcar_error(factura_id: str, intentos_previos: int, mensaje: str) -> None:
    nuevos_intentos = intentos_previos + 1
    estado = 'ERROR_PARSEO' if nuevos_intentos >= MAX_INTENTOS else 'PENDIENTE_ANALISIS'
    supabase.table('facturas_sri').update({
        'estado_analisis': estado,
        'motivo_fallo': mensaje,
        'intentos_analisis': nuevos_intentos,
    }).eq('id', factura_id).execute()


if __name__ == '__main__':
    logger.info('Worker de análisis SRI iniciado.')
    while True:
        try:
            procesados = procesar_pendientes()
            if procesados == 0:
                time.sleep(INTERVALO_SEGUNDOS)
        except Exception:
            logger.exception('Error en el ciclo del worker')
            time.sleep(INTERVALO_SEGUNDOS)
