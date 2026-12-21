module main

struct Request {
	headers map[string]string
}

struct Response {
	body string
}

fn handle(req Request) Response {
	return Response{ body: req.headers['x-name'] or { 'Hello' } }
}

fn serve(handler fn (Request) Response) {
	println(handler(Request{
		headers: {
			'x-name': 'Hello from V!'
		}
	}).body)
}

fn main() {
	serve(handle)
}
