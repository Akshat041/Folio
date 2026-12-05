# Architecture

Folio uses React, TypeScript, Vite, plain CSS, Lucide, IndexedDB, and Supabase. Plain CSS owns the theme and responsive layout. The storage module maps the same versioned post shape across demo, cloud, and backup formats.

Demo mode keeps content, media blobs, and drafts in IndexedDB. Cloud mode stores timestamped entries under owner-scoped PostgreSQL rows. Ordered attachment metadata and tags are embedded inside each entry. Original media sits in a private Storage bucket under owner and entry identifiers. RLS applies to both rows and objects. The browser obtains expiring signed media links on demand. External link cards render their URL and hostname locally.

Cloud writes upload original files before persisting an entry and attempt cleanup after failed writes or removal. Storage and PostgreSQL do not share transactions. A failed cleanup can leave a private orphan, which can be reconciled by comparing storage paths against current entry metadata.

The production service worker caches the public application and demo assets. Private cloud requests bypass the service worker cache. Drafts remain in browser storage, and cloud writes require connectivity. IndexedDB content remains available to the browser profile that created it.

The timeline renders entries in batches. Cloud reads request database pages, then combine entry metadata in memory for search, calendar, and rediscovery. A large archive would benefit from database-side search, date filtering and cursor pagination across UI and storage.
