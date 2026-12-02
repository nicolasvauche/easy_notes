# CouchDB with the app's settings baked in. The image's entrypoint changes ownership
# of /opt/couchdb/etc, so the settings are copied in rather than bind-mounted.
FROM couchdb:3.5.3
COPY --chown=couchdb:couchdb couchdb.ini /opt/couchdb/etc/default.d/easy-notes.ini
