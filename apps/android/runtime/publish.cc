// Android app-private storage may allow renames but reject hard links.
// RENAME_NOREPLACE commits an already-synced file without clobbering a concurrent winner.
#include <cerrno>
#include <fcntl.h>
#include <napi.h>
#include <stdio.h>
#include <string>
#include <sys/syscall.h>
#include <unistd.h>

namespace {
class Publish final : public Napi::AsyncWorker {
 public:
  Publish(Napi::Env env, std::string source, std::string destination)
      : AsyncWorker(env, "publish"), source_(std::move(source)),
        destination_(std::move(destination)), deferred_(Napi::Promise::Deferred::New(env)) {}

  Napi::Promise promise() const { return deferred_.Promise(); }

 protected:
  void Execute() override {
    if (syscall(SYS_renameat2, AT_FDCWD, source_.c_str(), AT_FDCWD,
                destination_.c_str(), RENAME_NOREPLACE) != 0) {
      error_ = errno;
    }
  }
  void OnOK() override { deferred_.Resolve(Napi::Number::New(Env(), error_)); }

 private:
  std::string source_;
  std::string destination_;
  Napi::Promise::Deferred deferred_;
  int error_ = 0;
};

Napi::Value publish(const Napi::CallbackInfo& info) {
  const auto source = info[0].As<Napi::String>().Utf8Value();
  const auto target = info[1].As<Napi::String>().Utf8Value();
  if (source.find('\0') != std::string::npos || target.find('\0') != std::string::npos)
    throw Napi::TypeError::New(info.Env(), "Invalid file name");
  auto task = std::make_unique<Publish>(info.Env(), source, target);
  const auto result = task->promise();
  task->Queue();
  task.release();
  return result;
}

Napi::Object init(Napi::Env env, Napi::Object exports) {
  exports.Set("publish", Napi::Function::New(env, publish));
  return exports;
}
}  // namespace

NODE_API_MODULE(publish, init)
