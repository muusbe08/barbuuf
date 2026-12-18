// Datos iniciales tomados de "bar buuf.xlsx" (ejemplos: sustitúyelos por los reales).
// En las recetas, las cantidades van en g (kg), ml (l) o ud. Stock, mínimos, ventas al mes y alérgenos: ejemplos.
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
  "rounding": 0.5,
  "demo": true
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 3,
   "par": 2,
   "allergens": [],
   "hist": [
    {
     "d": "2026-08-04",
     "p": 23.92
    },
    {
     "d": "2026-10-06",
     "p": 24.7
    },
    {
     "d": "2026-12-01",
     "p": 26
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 4,
   "par": 3,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 7.9
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 1.5,
   "par": 2,
   "allergens": [
    "pescado"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 24.5
    }
   ]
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
   "incVat": false,
   "loc": "Congelador",
   "stock": 2,
   "par": 3,
   "allergens": [
    "crustaceos"
   ],
   "hist": [
    {
     "d": "2026-08-04",
     "p": 16.2
    },
    {
     "d": "2026-10-06",
     "p": 18
    },
    {
     "d": "2026-12-01",
     "p": 18
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 8,
   "par": 5,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 2.9
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 12,
   "par": 10,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 0.9
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 6,
   "par": 4,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 1.1
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 0.8,
   "par": 0.5,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 6
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 10,
   "par": 12,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 0.8
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 5,
   "par": 6,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 2
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 3,
   "par": 2,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 2.2
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 2,
   "par": 2,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 2.1
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 45,
   "par": 60,
   "allergens": [
    "huevo"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 0.24
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 4,
   "par": 3,
   "allergens": [
    "lacteos"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 3.4
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 3.3,
   "par": 3.3,
   "allergens": [
    "lacteos"
   ],
   "hist": [
    {
     "d": "2026-08-04",
     "p": 6.9957
    },
    {
     "d": "2026-10-06",
     "p": 7.2121
    },
    {
     "d": "2026-12-01",
     "p": 7.2121
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 1.2,
   "par": 1,
   "allergens": [
    "lacteos"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 19.5
    }
   ]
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
   "incVat": false,
   "loc": "Cámara",
   "stock": 2,
   "par": 2,
   "allergens": [
    "lacteos"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 9.8
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 3,
   "par": 2,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 1.2
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 2,
   "par": 2,
   "allergens": [
    "gluten"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 0.9
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 1.6,
   "par": 1.6,
   "allergens": [
    "gluten",
    "lacteos",
    "soja"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 2.625
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 0.7,
   "par": 1.4,
   "allergens": [
    "gluten"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 3.2857
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 12,
   "par": 10,
   "allergens": [],
   "hist": [
    {
     "d": "2026-08-04",
     "p": 9.072
    },
    {
     "d": "2026-10-06",
     "p": 8.736
    },
    {
     "d": "2026-12-01",
     "p": 8.4
    }
   ]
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
   "incVat": false,
   "loc": "Congelador",
   "stock": 8,
   "par": 10,
   "allergens": [
    "pescado",
    "apio"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 1.8
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 0.4,
   "par": 0.25,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 19
    }
   ]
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
   "incVat": false,
   "loc": "Barra",
   "stock": 3,
   "par": 1.5,
   "allergens": [
    "sulfitos"
   ],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 4.6667
    }
   ]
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
   "incVat": false,
   "loc": "Almacén",
   "stock": 0.002,
   "par": 0.002,
   "allergens": [],
   "hist": [
    {
     "d": "2026-12-01",
     "p": 4500
    }
   ]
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
   ],
   "sold": 120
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
   ],
   "sold": 90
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
   ],
   "sold": 160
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
   ],
   "sold": 210
  }
 ],
 "updatedAt": 0,
 "purchases": [
  {
   "id": "p1",
   "d": "2026-10-06",
   "ing": "i1",
   "qty": 9.5,
   "price": 247,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p2",
   "d": "2026-10-06",
   "ing": "i4",
   "qty": 7.6,
   "price": 136.8,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p3",
   "d": "2026-10-06",
   "ing": "i2",
   "qty": 7.8,
   "price": 61.62,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p4",
   "d": "2026-10-06",
   "ing": "i15",
   "qty": 6.9,
   "price": 49.76,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p5",
   "d": "2026-10-06",
   "ing": "i22",
   "qty": 4.4,
   "price": 36.96,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p6",
   "d": "2026-10-06",
   "ing": "i9",
   "qty": 46.4,
   "price": 37.12,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p7",
   "d": "2026-10-06",
   "ing": "i16",
   "qty": 1.3,
   "price": 25.35,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p8",
   "d": "2026-10-06",
   "ing": "i13",
   "qty": 103.2,
   "price": 24.77,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p9",
   "d": "2026-10-13",
   "ing": "i1",
   "qty": 9.5,
   "price": 247,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p10",
   "d": "2026-10-13",
   "ing": "i4",
   "qty": 7.6,
   "price": 136.8,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p11",
   "d": "2026-10-13",
   "ing": "i2",
   "qty": 7.8,
   "price": 61.62,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p12",
   "d": "2026-10-13",
   "ing": "i15",
   "qty": 6.9,
   "price": 49.76,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p13",
   "d": "2026-10-13",
   "ing": "i22",
   "qty": 4.4,
   "price": 36.96,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p14",
   "d": "2026-10-13",
   "ing": "i9",
   "qty": 46.4,
   "price": 37.12,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p15",
   "d": "2026-10-13",
   "ing": "i16",
   "qty": 1.3,
   "price": 25.35,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p16",
   "d": "2026-10-13",
   "ing": "i13",
   "qty": 103.2,
   "price": 24.77,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p17",
   "d": "2026-10-20",
   "ing": "i1",
   "qty": 9.5,
   "price": 247,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p18",
   "d": "2026-10-20",
   "ing": "i4",
   "qty": 7.6,
   "price": 136.8,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p19",
   "d": "2026-10-20",
   "ing": "i2",
   "qty": 7.8,
   "price": 61.62,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p20",
   "d": "2026-10-20",
   "ing": "i15",
   "qty": 6.9,
   "price": 49.76,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p21",
   "d": "2026-10-20",
   "ing": "i22",
   "qty": 4.4,
   "price": 36.96,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p22",
   "d": "2026-10-20",
   "ing": "i9",
   "qty": 46.4,
   "price": 37.12,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p23",
   "d": "2026-10-20",
   "ing": "i16",
   "qty": 1.3,
   "price": 25.35,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p24",
   "d": "2026-10-20",
   "ing": "i13",
   "qty": 103.2,
   "price": 24.77,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p25",
   "d": "2026-10-27",
   "ing": "i1",
   "qty": 9.5,
   "price": 247,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p26",
   "d": "2026-10-27",
   "ing": "i4",
   "qty": 7.6,
   "price": 136.8,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p27",
   "d": "2026-10-27",
   "ing": "i2",
   "qty": 7.8,
   "price": 61.62,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p28",
   "d": "2026-10-27",
   "ing": "i15",
   "qty": 6.9,
   "price": 49.76,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p29",
   "d": "2026-10-27",
   "ing": "i22",
   "qty": 4.4,
   "price": 36.96,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p30",
   "d": "2026-10-27",
   "ing": "i9",
   "qty": 46.4,
   "price": 37.12,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p31",
   "d": "2026-10-27",
   "ing": "i16",
   "qty": 1.3,
   "price": 25.35,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p32",
   "d": "2026-10-27",
   "ing": "i13",
   "qty": 103.2,
   "price": 24.77,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p33",
   "d": "2026-11-03",
   "ing": "i1",
   "qty": 10.6,
   "price": 275.6,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p34",
   "d": "2026-11-03",
   "ing": "i4",
   "qty": 8.4,
   "price": 151.2,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p35",
   "d": "2026-11-03",
   "ing": "i2",
   "qty": 8.7,
   "price": 68.73,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p36",
   "d": "2026-11-03",
   "ing": "i15",
   "qty": 7.6,
   "price": 54.81,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p37",
   "d": "2026-11-03",
   "ing": "i22",
   "qty": 4.9,
   "price": 41.16,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p38",
   "d": "2026-11-03",
   "ing": "i9",
   "qty": 51.5,
   "price": 41.2,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p39",
   "d": "2026-11-03",
   "ing": "i16",
   "qty": 1.4,
   "price": 27.3,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p40",
   "d": "2026-11-03",
   "ing": "i13",
   "qty": 114.3,
   "price": 27.43,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p41",
   "d": "2026-11-10",
   "ing": "i1",
   "qty": 10.6,
   "price": 275.6,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p42",
   "d": "2026-11-10",
   "ing": "i4",
   "qty": 8.4,
   "price": 151.2,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p43",
   "d": "2026-11-10",
   "ing": "i2",
   "qty": 8.7,
   "price": 68.73,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p44",
   "d": "2026-11-10",
   "ing": "i15",
   "qty": 7.6,
   "price": 54.81,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p45",
   "d": "2026-11-10",
   "ing": "i22",
   "qty": 4.9,
   "price": 41.16,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p46",
   "d": "2026-11-10",
   "ing": "i9",
   "qty": 51.5,
   "price": 41.2,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p47",
   "d": "2026-11-10",
   "ing": "i16",
   "qty": 1.4,
   "price": 27.3,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p48",
   "d": "2026-11-10",
   "ing": "i13",
   "qty": 114.3,
   "price": 27.43,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p49",
   "d": "2026-11-17",
   "ing": "i1",
   "qty": 10.6,
   "price": 275.6,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p50",
   "d": "2026-11-17",
   "ing": "i4",
   "qty": 8.4,
   "price": 151.2,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p51",
   "d": "2026-11-17",
   "ing": "i2",
   "qty": 8.7,
   "price": 68.73,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p52",
   "d": "2026-11-17",
   "ing": "i15",
   "qty": 7.6,
   "price": 54.81,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p53",
   "d": "2026-11-17",
   "ing": "i22",
   "qty": 4.9,
   "price": 41.16,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p54",
   "d": "2026-11-17",
   "ing": "i9",
   "qty": 51.5,
   "price": 41.2,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p55",
   "d": "2026-11-17",
   "ing": "i16",
   "qty": 1.4,
   "price": 27.3,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p56",
   "d": "2026-11-17",
   "ing": "i13",
   "qty": 114.3,
   "price": 27.43,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p57",
   "d": "2026-11-24",
   "ing": "i1",
   "qty": 10.6,
   "price": 275.6,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p58",
   "d": "2026-11-24",
   "ing": "i4",
   "qty": 8.4,
   "price": 151.2,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p59",
   "d": "2026-11-24",
   "ing": "i2",
   "qty": 8.7,
   "price": 68.73,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p60",
   "d": "2026-11-24",
   "ing": "i15",
   "qty": 7.6,
   "price": 54.81,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p61",
   "d": "2026-11-24",
   "ing": "i22",
   "qty": 4.9,
   "price": 41.16,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p62",
   "d": "2026-11-24",
   "ing": "i9",
   "qty": 51.5,
   "price": 41.2,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p63",
   "d": "2026-11-24",
   "ing": "i16",
   "qty": 1.4,
   "price": 27.3,
   "incVat": false,
   "vat": 9
  },
  {
   "id": "p64",
   "d": "2026-11-24",
   "ing": "i13",
   "qty": 114.3,
   "price": 27.43,
   "incVat": false,
   "vat": 9
  }
 ],
 "closings": [
  {
   "id": "c1",
   "d": "2026-10-01",
   "value": 480,
   "sales": null
  },
  {
   "id": "c2",
   "d": "2026-11-01",
   "value": 520,
   "sales": 8400
  },
  {
   "id": "c3",
   "d": "2026-12-01",
   "value": 505.45,
   "sales": 8900
  }
 ]
};
