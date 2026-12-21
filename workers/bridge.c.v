module workers

// Keys are private to the bridge. An absent value has length -1.
fn C.wv_read(key &u8, key_len int, index int, dest &u8) int
fn C.wv_header(target int, key &u8, key_len int, value &u8, value_len int)
fn C.wv_respond(status int, data &u8, len int)

fn lookup(key string, index int) ?string {
	len := C.wv_read(key.str, key.len, index, unsafe { nil })
	if len < 0 {
		return none
	}
	if len == 0 {
		return ''
	}
	buf := unsafe { malloc_noscan(len + 1) }
	C.wv_read(key.str, key.len, index, buf)
	unsafe {
		buf[len] = 0
		return buf.vstring_with_len(len)
	}
}

fn read(key string) string {
	return lookup(key, 0) or { '' }
}

pub fn env(name string) ?string {
	return lookup('env.' + name, 0)
}

fn headers(key string) map[string]string {
	mut result := map[string]string{}
	for i := 0; ; i += 2 {
		name := lookup(key, i) or { break }
		result[name] = lookup(key, i + 1) or { '' }
	}
	return result
}

fn request() Request {
	mut query := map[string][]string{}
	for i := 0; ; i += 2 {
		name := lookup('query', i) or { break }
		value := lookup('query', i + 1) or { '' }
		query[name] << value
	}
	return Request{
		method:  read('method')
		url:     read('url')
		path:    read('path')
		body:    read('body')
		headers: headers('headers')
		query:   query
	}
}

fn respond(res Response) {
	for key, value in res.headers {
		C.wv_header(0, key.str, key.len, value.str, value.len)
	}
	C.wv_respond(res.status, res.body.str, res.body.len)
}

pub fn serve(handler fn (Request) Response) {
	if read('event') == 'fetch' {
		respond(handler(request()))
	}
}
