'use strict';

function esCadenaNoVacia(valor) {
  return typeof valor === 'string' && valor.trim().length > 0;
}

function esNumeroFinito(valor) {
  return typeof valor === 'number' && Number.isFinite(valor);
}

function aCentavos(pesos) {
  return Math.round(Number(pesos) * 100);
}

function esBooleanoQuery(valor) {
  return valor === 'true' || valor === 'false';
}

module.exports = {
  esCadenaNoVacia: esCadenaNoVacia,
  esNumeroFinito: esNumeroFinito,
  aCentavos: aCentavos,
  esBooleanoQuery: esBooleanoQuery
};
