// Datos iniciales tomados de "bar buuf.xlsx" (ejemplos: sustitúyelos por los reales).
// En las recetas, las cantidades van en g (kg), ml (l) o ud.
export const SEED = {
 "v": 1,
 "config": {
  "name": "Bar Buuf",
  "vatFood": 9,
  "vatAlcohol": 21,
  "foodCostTarget": 30,
  "misc": 3,
  "laborMethod": "min",
  "staffCost": 7500,
  "staffHours": 520,
  "productive": 75,
  "laborPct": 30,
  "margin": 45,
  "rounding": 0.5
 },
 "ingredients": [
  {
   "id": "i1",
   "name": "Solomillo de ternera",
   "cat": "Carnes",
   "prov": "Carnicería",
   "fmt": "Pieza al vacío",
   "price": 52,
   "qty": 2,
   "unit": "kg",
   "yld": 85,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i2",
   "name": "Pechuga de pollo",
   "cat": "Carnes",
   "prov": "Carnicería",
   "fmt": "Bandeja 2 kg",
   "price": 15.8,
   "qty": 2,
   "unit": "kg",
   "yld": 95,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i3",
   "name": "Salmón fresco (lomo)",
   "cat": "Pescados",
   "prov": "Pescadería",
   "fmt": "Lomo",
   "price": 24.5,
   "qty": 1,
   "unit": "kg",
   "yld": 90,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i4",
   "name": "Gambas",
   "cat": "Pescados",
   "prov": "Pescadería",
   "fmt": "Caja 1 kg",
   "price": 18,
   "qty": 1,
   "unit": "kg",
   "yld": 55,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i5",
   "name": "Arroz bomba",
   "cat": "Secos",
   "prov": "Mayorista",
   "fmt": "Saco 5 kg",
   "price": 14.5,
   "qty": 5,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i6",
   "name": "Patata",
   "cat": "Verduras",
   "prov": "Frutería",
   "fmt": "Saco 10 kg",
   "price": 9,
   "qty": 10,
   "unit": "kg",
   "yld": 80,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i7",
   "name": "Cebolla",
   "cat": "Verduras",
   "prov": "Frutería",
   "fmt": "Saco 5 kg",
   "price": 5.5,
   "qty": 5,
   "unit": "kg",
   "yld": 90,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i8",
   "name": "Ajo",
   "cat": "Verduras",
   "prov": "Frutería",
   "fmt": "Malla 1 kg",
   "price": 6,
   "qty": 1,
   "unit": "kg",
   "yld": 85,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i9",
   "name": "Lechuga romana",
   "cat": "Verduras",
   "prov": "Frutería",
   "fmt": "Caja 12 ud",
   "price": 9.6,
   "qty": 12,
   "unit": "ud",
   "yld": 70,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i10",
   "name": "Tomate",
   "cat": "Verduras",
   "prov": "Frutería",
   "fmt": "Caja 6 kg",
   "price": 12,
   "qty": 6,
   "unit": "kg",
   "yld": 92,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i11",
   "name": "Pimiento rojo",
   "cat": "Verduras",
   "prov": "Frutería",
   "fmt": "Caja 5 kg",
   "price": 11,
   "qty": 5,
   "unit": "kg",
   "yld": 80,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i12",
   "name": "Limón",
   "cat": "Frutas",
   "prov": "Frutería",
   "fmt": "Malla 3 kg",
   "price": 6.3,
   "qty": 3,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i13",
   "name": "Huevo",
   "cat": "Lácteos y huevos",
   "prov": "Mayorista",
   "fmt": "Caja 30 ud",
   "price": 7.2,
   "qty": 30,
   "unit": "ud",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i14",
   "name": "Nata para cocinar 35%",
   "cat": "Lácteos y huevos",
   "prov": "Mayorista",
   "fmt": "Brick 1 l",
   "price": 3.4,
   "qty": 1,
   "unit": "l",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i15",
   "name": "Queso crema",
   "cat": "Lácteos y huevos",
   "prov": "Mayorista",
   "fmt": "Tarrina 1,65 kg",
   "price": 11.9,
   "qty": 1.65,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i16",
   "name": "Queso parmesano",
   "cat": "Lácteos y huevos",
   "prov": "Mayorista",
   "fmt": "Cuña 1 kg",
   "price": 19.5,
   "qty": 1,
   "unit": "kg",
   "yld": 95,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i17",
   "name": "Mantequilla",
   "cat": "Lácteos y huevos",
   "prov": "Mayorista",
   "fmt": "Bloque 1 kg",
   "price": 9.8,
   "qty": 1,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i18",
   "name": "Azúcar",
   "cat": "Secos",
   "prov": "Mayorista",
   "fmt": "Saco 1 kg",
   "price": 1.2,
   "qty": 1,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i19",
   "name": "Harina",
   "cat": "Secos",
   "prov": "Mayorista",
   "fmt": "Saco 1 kg",
   "price": 0.9,
   "qty": 1,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i20",
   "name": "Galletas tipo María",
   "cat": "Secos",
   "prov": "Mayorista",
   "fmt": "Paquete 800 g",
   "price": 2.1,
   "qty": 0.8,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i21",
   "name": "Pan de molde (picatostes)",
   "cat": "Panadería",
   "prov": "Panadería",
   "fmt": "Paquete 700 g",
   "price": 2.3,
   "qty": 0.7,
   "unit": "kg",
   "yld": 90,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i22",
   "name": "Aceite de oliva virgen extra",
   "cat": "Aceites",
   "prov": "Mayorista",
   "fmt": "Garrafa 5 l",
   "price": 42,
   "qty": 5,
   "unit": "l",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i23",
   "name": "Caldo de pescado",
   "cat": "Elaboraciones",
   "prov": "Propio",
   "fmt": "Lote 10 l",
   "price": 18,
   "qty": 10,
   "unit": "l",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i24",
   "name": "Pimienta negra en grano",
   "cat": "Especias",
   "prov": "Mayorista",
   "fmt": "Bote 500 g",
   "price": 9.5,
   "qty": 0.5,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  },
  {
   "id": "i25",
   "name": "Vino tinto de cocina",
   "cat": "Bebidas",
   "prov": "Bodega",
   "fmt": "Botella 0,75 l",
   "price": 3.5,
   "qty": 0.75,
   "unit": "l",
   "yld": 100,
   "vat": 21,
   "incVat": false
  },
  {
   "id": "i26",
   "name": "Azafrán",
   "cat": "Especias",
   "prov": "Mayorista",
   "fmt": "Sobre 1 g",
   "price": 4.5,
   "qty": 0.001,
   "unit": "kg",
   "yld": 100,
   "vat": 9,
   "incVat": false
  }
 ],
 "dishes": [
  {
   "id": "d1",
   "name": "Solomillo a la pimienta con patatas",
   "cat": "Principales",
   "portions": 1,
   "minutes": 15,
   "margin": null,
   "vat": 9,
   "menuPrice": 24,
   "lines": [
    {
     "ing": "i1",
     "q": 200
    },
    {
     "ing": "i6",
     "q": 250
    },
    {
     "ing": "i14",
     "q": 60
    },
    {
     "ing": "i24",
     "q": 5
    },
    {
     "ing": "i17",
     "q": 15
    },
    {
     "ing": "i25",
     "q": 30
    },
    {
     "ing": "i22",
     "q": 40
    }
   ]
  },
  {
   "id": "d2",
   "name": "Arroz con gambas (2 pers.)",
   "cat": "Arroces",
   "portions": 2,
   "minutes": 35,
   "margin": null,
   "vat": 9,
   "menuPrice": 34,
   "lines": [
    {
     "ing": "i5",
     "q": 200
    },
    {
     "ing": "i4",
     "q": 300
    },
    {
     "ing": "i23",
     "q": 700
    },
    {
     "ing": "i10",
     "q": 100
    },
    {
     "ing": "i11",
     "q": 80
    },
    {
     "ing": "i7",
     "q": 60
    },
    {
     "ing": "i8",
     "q": 10
    },
    {
     "ing": "i26",
     "q": 0.2
    },
    {
     "ing": "i22",
     "q": 50
    }
   ]
  },
  {
   "id": "d3",
   "name": "Ensalada César con pollo",
   "cat": "Entrantes",
   "portions": 1,
   "minutes": 8,
   "margin": null,
   "vat": 9,
   "menuPrice": 13.5,
   "lines": [
    {
     "ing": "i9",
     "q": 0.5
    },
    {
     "ing": "i2",
     "q": 130
    },
    {
     "ing": "i16",
     "q": 25
    },
    {
     "ing": "i21",
     "q": 40
    },
    {
     "ing": "i13",
     "q": 1
    },
    {
     "ing": "i12",
     "q": 20
    },
    {
     "ing": "i22",
     "q": 30
    },
    {
     "ing": "i8",
     "q": 3
    }
   ]
  },
  {
   "id": "d4",
   "name": "Tarta de queso (tarta entera)",
   "cat": "Postres",
   "portions": 10,
   "minutes": 60,
   "margin": 55,
   "vat": 9,
   "menuPrice": 6.5,
   "lines": [
    {
     "ing": "i15",
     "q": 900
    },
    {
     "ing": "i14",
     "q": 300
    },
    {
     "ing": "i13",
     "q": 5
    },
    {
     "ing": "i18",
     "q": 200
    },
    {
     "ing": "i19",
     "q": 30
    },
    {
     "ing": "i20",
     "q": 200
    },
    {
     "ing": "i17",
     "q": 80
    }
   ]
  }
 ],
 "updatedAt": 0
};
