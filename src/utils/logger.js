import chalk from 'chalk';

const PAD = '  ';
const VERSION = '1.0.0';

function line(str = '') {
  console.log(PAD + str);
}

export const log = {
  info(msg) {
    line(chalk.cyan(msg));
  },
  success(msg) {
    line(chalk.green(msg));
  },
  ok(msg) {
    line(chalk.green('[ok] ') + msg);
  },
  warn(msg) {
    line(chalk.yellow(msg));
  },
  error(msg) {
    line(chalk.red(msg));
  },
  dim(msg) {
    line(chalk.dim(msg));
  },
  blank() {
    console.log('');
  },
  divider() {
    line(chalk.dim('─'.repeat(60)));
  },
  step(n, total, msg) {
    console.log('');
    line(chalk.bgGreen.black(` STEP ${n}/${total} `) + '  ' + chalk.bold(msg));
    line(chalk.dim('─'.repeat(60)));
  },
  banner() {
    process.stdout.write('\x1Bc');
    console.log('');
    line(chalk.bold.cyan('ShipDroid'));
    line(chalk.dim('Lovable web app -> signed Android AAB'));
    line(chalk.dim('v' + VERSION));
    console.log('');
  },
};
