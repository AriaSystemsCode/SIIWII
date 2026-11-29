using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace onetouch.AppItems
{
    internal sealed class StockQtyValidationTrace : IDisposable
    {
        private static readonly AsyncLocal<StockQtyValidationTrace> Current = new();
        private static readonly Lazy<IDisposable> EfListener = new(() =>
            DiagnosticListener.AllListeners.Subscribe(new Observer<DiagnosticListener>(listener =>
            {
                if (listener.Name == "Microsoft.EntityFrameworkCore")
                {
                    listener.Subscribe(new Observer<KeyValuePair<string, object>>(OnCommand),
                        name => Current.Value != null && IsCommandEvent(name));
                }
            })));

        // EF normally parameterizes values. Also mask literals and comments in the SQL text.
        private static readonly Regex SqlValues = new(
            @"\[(?:[^\]]|\]\])*\]|N?'(?:''|[^'])*'|--[^\r\n]*|/\*[\s\S]*?\*/|(?<![\w@])\d+(?:\.\d+)?(?!\w)",
            RegexOptions.Compiled | RegexOptions.IgnoreCase);
        private static readonly Regex Whitespace = new(@"\s+", RegexOptions.Compiled);

        private readonly Action<string> _write;
        private readonly StockQtyValidationTrace _previous;
        private readonly string _id = Guid.NewGuid().ToString("N");
        private readonly Stopwatch _total = Stopwatch.StartNew();
        private readonly Stopwatch _stageTimer = Stopwatch.StartNew();
        private string _stage = "setup";
        private string _outcome = "incomplete";
        private int _commands;
        private long _sqlTicks;

        public StockQtyValidationTrace(Action<string> write, int? tenantId)
        {
            _write = write;
            _previous = Current.Value;
            _ = EfListener.Value;
            Current.Value = this;
            Write($"start tenantId={tenantId}");
        }

        public void Next(string stage, string counts = "")
        {
            Write($"stage={_stage} elapsedMs={Milliseconds(_stageTimer.Elapsed)} {counts}");
            _stage = stage;
            _stageTimer.Restart();
        }

        public void Complete(int rows, int passed, int failed)
        {
            _outcome = "completed";
            Write($"results rows={rows} passed={passed} failed={failed}");
        }

        public void Fail(Exception exception)
        {
            _outcome = "failed";
            Write($"failure stage={_stage} exceptionType={exception.GetType().Name}");
        }

        public void Dispose()
        {
            Current.Value = _previous;
            Write($"stage={_stage} elapsedMs={Milliseconds(_stageTimer.Elapsed)}");
            Write($"end outcome={_outcome} elapsedMs={Milliseconds(_total.Elapsed)} " +
                $"sqlCommands={_commands} sqlDurationMs={Milliseconds(TimeSpan.FromTicks(_sqlTicks))}");
        }

        private static bool IsCommandEvent(string name) =>
            name == RelationalEventId.CommandExecuted.Name ||
            name == RelationalEventId.CommandError.Name ||
            name == RelationalEventId.CommandCanceled.Name;

        private static void OnCommand(KeyValuePair<string, object> entry)
        {
            var trace = Current.Value;
            if (trace == null || !IsCommandEvent(entry.Key) || entry.Value is not CommandEndEventData command)
                return;

            int sequence = Interlocked.Increment(ref trace._commands);
            Interlocked.Add(ref trace._sqlTicks, command.Duration.Ticks);
            string status = entry.Key == RelationalEventId.CommandExecuted.Name ? "completed" :
                entry.Key == RelationalEventId.CommandCanceled.Name ? "canceled" : "failed";
            string sql = SqlValues.Replace(command.Command.CommandText,
                match => match.Value.StartsWith("[", StringComparison.Ordinal) ? match.Value : "?");
            sql = Whitespace.Replace(sql, " ").Trim();
            trace.Write($"sql sequence={sequence} stage={trace._stage} status={status} " +
                $"elapsedMs={Milliseconds(command.Duration)} parameterCount={command.Command.Parameters.Count} command={sql}");
        }

        private void Write(string message) => _write($"[StockQtyValidateExcel] trace={_id} {message}");

        private static string Milliseconds(TimeSpan value) =>
            value.TotalMilliseconds.ToString("F2", CultureInfo.InvariantCulture);

        private sealed class Observer<T> : IObserver<T>
        {
            private readonly Action<T> _onNext;

            public Observer(Action<T> onNext) => _onNext = onNext;
            public void OnNext(T value) => _onNext(value);
            public void OnCompleted() { }
            public void OnError(Exception error) { }
        }
    }
}
