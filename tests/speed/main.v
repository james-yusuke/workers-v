module main

import workers

fn handle(req workers.Request) workers.Response {
	db := workers.d1('DB')
	if req.path == '/value' {
		text := db.first_text('SELECT ? AS value WHERE ? <> 0', [req.body, req.body.len], 'value') or {
			return workers.status(err.code(), 'missing')
		}
		return workers.text(text)
	}
	if req.path == '/json' {
		rows := db.all_json('SELECT ? AS value', [req.body]) or { return workers.status(500, 'error') }
		return workers.text(rows)
	}
	data := workers.invoke('TRANSFORM', req.path, req.body, req.param('tag')) or {
		return workers.status(400, 'failed')
	}
	return workers.text(data)
}

fn main() {
	workers.serve(handle)
}
