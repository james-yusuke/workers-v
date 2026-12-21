module main

struct Request {
	headers map[string]string
}

fn handler(req Request) string {
	return req.headers['x-name'] or { 'missing' }
}

fn main() {
	req := Request{
		headers: {
			'x-name': 'Hello from V!'
		}
	}
	println(handler(req))
}
