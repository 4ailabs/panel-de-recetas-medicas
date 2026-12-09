# Panel de Recetas Médicas

Una aplicación web para generar y gestionar recetas médicas con funcionalidad de exportación a PDF.

## Características

- ✅ Interfaz intuitiva para crear recetas médicas
- ✅ Exportación a PDF
- ✅ Diseño responsivo
- ✅ Integración con Airtable para almacenamiento de datos

## Tecnologías

- **Frontend**: React 19 + TypeScript
- **Build Tool**: Vite
- **Styling**: Tailwind CSS
- **PDF Generation**: jsPDF (carta, Source Serif 4 incrustada)
- **Database**: Airtable

## Instalación Local

1. Clona el repositorio:
```bash
git clone <tu-repositorio-url>
cd panel-de-recetas-médicas
```

2. Instala las dependencias:
```bash
npm install
```

3. Ejecuta el servidor de desarrollo:
```bash
npm run dev
```

## Despliegue en Vercel

### Opción 1: Desde GitHub (Recomendado)

1. Sube tu código a GitHub:
```bash
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/tu-usuario/tu-repositorio.git
git push -u origin main
```

2. Ve a [Vercel](https://vercel.com) y conecta tu repositorio de GitHub

### Opción 2: Vercel CLI

1. Instala Vercel CLI:
```bash
npm i -g vercel
```

2. Despliega:
```bash
vercel
```

## Scripts Disponibles

- `npm run dev` - Servidor de desarrollo
- `npm run build` - Build para producción
- `npm run preview` - Preview del build

## Estructura del Proyecto

```
├── components/
│   ├── AuthGate.tsx        # Inicio de sesión (Supabase Auth)
│   ├── SOAPForm.tsx        # Nota SOAP (se guarda, no se imprime)
│   ├── panel/              # Panel de consulta (búsqueda, tratamiento, estudios, historial)
│   └── sheet/              # Hoja carta de vista previa
├── lib/                    # Lógica con pruebas: expediente, folios, estudios, hoja, borrador
├── services/
│   ├── supabaseService.ts  # Pacientes y documentos
│   └── pdfNativeService.ts # PDF carta
├── styles/panel.css        # Estilos del panel
├── public/fonts/           # Source Serif 4 (OFL) para el PDF
├── App.tsx                 # Orquestador del panel
└── vercel.json             # Encabezados de seguridad
```

## Contribuir

1. Fork el proyecto
2. Crea una rama para tu feature (`git checkout -b feature/AmazingFeature`)
3. Commit tus cambios (`git commit -m 'Add some AmazingFeature'`)
4. Push a la rama (`git push origin feature/AmazingFeature`)
5. Abre un Pull Request

## Licencia

Este proyecto está bajo la Licencia MIT.
