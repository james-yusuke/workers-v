module main

import workers

fn handler(req workers.Request) workers.Response {
	if req.path == '/' {
		return workers.text('Hello from V!')
	}
	return workers.status(404, 'Not found')
}

fn main() {
	workers.serve(handler)
}
