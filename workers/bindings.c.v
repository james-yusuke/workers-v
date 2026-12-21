module workers

import json2

fn C.wv_call(op &u8, ol int, binding &u8, bl int, key &u8, kl int, data &u8, dl int, meta &u8, ml int) int

fn call(op string, binding string, key string, data string, meta string) !int {
	code := C.wv_call(op.str, op.len, binding.str, binding.len, key.str, key.len, data.str,
		data.len, meta.str, meta.len)
	if code < 0 {
		return error_with_code(read('result'), -code)
	}
	return code
}

@[params]
pub struct FetchOptions {
pub:
	method  string = 'GET'
	headers map[string]string
	body    string
}

pub fn fetch(url string, options FetchOptions) !Response {
	return send_request('fetch', '', url, options, '')
}

fn send_request(op string, binding string, url string, options FetchOptions, object_name string) !Response {
	for key, value in options.headers {
		C.wv_header(1, key.str, key.len, value.str, value.len)
	}
	meta := if op == 'object' {
		json2.encode([options.method, object_name])
	} else {
		options.method
	}
	code := call(op, binding, url, options.body, meta)!
	return Response{
		status:  code
		body:    read('result')
		headers: headers('result_headers')
	}
}

pub struct Store {
	kind    string
	binding string
}

pub fn kv(binding string) Store {
	return Store{ kind: 'kv', binding: binding }
}

pub fn r2(binding string) Store {
	return Store{ kind: 'r2', binding: binding }
}

pub fn (store Store) put(key string, value string) ! {
	call(store.kind + '.put', store.binding, key, value, '')!
}

pub fn (store Store) get(key string) !string {
	call(store.kind + '.get', store.binding, key, '', '')!
	return read('result')
}

pub fn (store Store) delete(key string) ! {
	call(store.kind + '.delete', store.binding, key, '', '')!
}

pub struct Database {
	binding string
}

pub fn d1(binding string) Database {
	return Database{ binding: binding }
}

pub fn (db Database) run(query string, params []json2.Any) !int {
	return call('d1.run', db.binding, query, json2.encode(params), '')
}

// first_text returns the projected text column directly. A missing value has code 404.
pub fn (db Database) first_text(query string, params []json2.Any, column string) !string {
	call('d1.first_text', db.binding, query, json2.encode(params), column)!
	return read('result')
}

// all_json avoids a second JSON decode/encode for already projected rows.
pub fn (db Database) all_json(query string, params []json2.Any) !string {
	call('d1.all', db.binding, query, json2.encode(params), '')!
	return read('result')
}

pub fn (db Database) all[T](query string, params []json2.Any) ![]T {
	return json2.decode[[]T](db.all_json(query, params)!)
}

// invoke calls a named text adapter explicitly supplied in the JS host environment.
pub fn invoke(binding string, operation string, data string, meta string) !string {
	call('invoke', binding, operation, data, meta)!
	return read('result')
}
