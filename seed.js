// Datos iniciales: un solo plato de ejemplo (Tarta de queso) con sus ingredientes.
// En las recetas cada línea lleva su propia unidad (g, kg, ml, l o ud).
export const SEED = {
 "v": 1,
 "config": {
  "name": "Bar Buuf",
  "vatFood": 9,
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
  }
 ],
 "dishes": [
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
   "id": "p4",
   "d": "2026-10-06",
   "ing": "i15",
   "qty": 6.9,
   "price": 49.76,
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
   "id": "p12",
   "d": "2026-10-13",
   "ing": "i15",
   "qty": 6.9,
   "price": 49.76,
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
   "id": "p20",
   "d": "2026-10-20",
   "ing": "i15",
   "qty": 6.9,
   "price": 49.76,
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
   "id": "p28",
   "d": "2026-10-27",
   "ing": "i15",
   "qty": 6.9,
   "price": 49.76,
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
   "id": "p36",
   "d": "2026-11-03",
   "ing": "i15",
   "qty": 7.6,
   "price": 54.81,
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
   "id": "p44",
   "d": "2026-11-10",
   "ing": "i15",
   "qty": 7.6,
   "price": 54.81,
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
   "id": "p52",
   "d": "2026-11-17",
   "ing": "i15",
   "qty": 7.6,
   "price": 54.81,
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
   "id": "p60",
   "d": "2026-11-24",
   "ing": "i15",
   "qty": 7.6,
   "price": 54.81,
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
 "closings": [],
 "tr": {}
};
