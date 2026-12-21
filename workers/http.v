module workers

pub struct Request {
pub:
	method  string
	url     string
	path    string
	headers map[string]string
	query   map[string][]string
	body    string
}

pub fn (req Request) header(name string) string {
	return req.headers[name.to_lower()]
}

pub fn (req Request) param(name string) string {
	values := req.query[name]
	return if values.len == 0 { '' } else { values[0] }
}

pub struct Response {
pub mut:
	status  int = 200
	headers map[string]string
	body    string
}

pub fn text(body string) Response {
	return Response{
		headers: {
			'content-type': 'text/plain; charset=utf-8'
		}
		body:    body
	}
}

pub fn status(code int, body string) Response {
	mut res := text(body)
	res.status = code
	return res
}
