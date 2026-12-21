module main

import workers

struct Item {
	id   int
	name string
}

fn handle(req workers.Request) !workers.Response {
	match req.path {
		'/kv', '/r2' {
			store := if req.path == '/kv' { workers.kv('CACHE') } else { workers.r2('BUCKET') }
			key := req.param('key')
			match req.method {
				'PUT' { store.put(key, req.body)! }
				'DELETE' { store.delete(key)! }
				'GET' { return workers.Response{ body: store.get(key)! } }
				else { return workers.status(405, 'Method not allowed') }
			}
			return workers.status(204, '')
		}
		'/items' {
			db := workers.d1('DB')
			db.run('CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, name TEXT)', [])!
			if req.method == 'POST' {
				changed := db.run('INSERT INTO items (name) VALUES (?)', [req.body])!
				return workers.text(changed.str())
			}
			items := db.all[Item]('SELECT id, name FROM items WHERE id > ? ORDER BY id', [0])!
			return workers.json(items)
		}
		'/fetch' {
			origin := workers.env('ORIGIN') or { return workers.status(503, 'No origin') }
			return workers.fetch(origin + '/v',
				method:  'POST'
				headers: {
					'x-client': 'workers-v'
				}
				body:    req.body
			)
		}
		else { return workers.status(404, 'Not found') }
	}
}

fn handler(req workers.Request) workers.Response {
	return handle(req) or {
		if err.code() == 404 {
			return workers.status(404, 'Not found')
		}
		eprintln(err)
		return workers.status(502, 'Binding failed')
	}
}

fn main() {
	workers.serve(handler)
}
