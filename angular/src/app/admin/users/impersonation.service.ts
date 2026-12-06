import { Injectable } from '@angular/core';
import { AppAuthService } from '@app/shared/common/auth/app-auth.service';
import {
    AccountServiceProxy,
    ImpersonateInput,
    ImpersonateOutput,
    DelegatedImpersonateInput
} from '@shared/service-proxies/service-proxies';

@Injectable()
export class ImpersonationService {

    constructor(
        private _accountService: AccountServiceProxy,
        private _authService: AppAuthService
    ) {}

    private getImpersonationUrl(
        token: string,
        tenantId?: number,
        userDelegationId?: number
    ): string {

        const baseUrl = window.location.origin + '/';

        let targetUrl =
            baseUrl +
            '?impersonationToken=' +
            encodeURIComponent(token);

        if (tenantId != null) {
            targetUrl += '&tenantId=' + tenantId;
        }

        if (userDelegationId != null) {
            targetUrl += '&userDelegationId=' + userDelegationId;
        }

        return targetUrl;
    }

    impersonate(userId: number, tenantId?: number): void {

        const input = new ImpersonateInput();
        input.userId = userId;
        input.tenantId = tenantId;

        this._accountService.impersonate(input)
            .subscribe((result: ImpersonateOutput) => {

                const targetUrl = this.getImpersonationUrl(
                    result.impersonationToken,
                    input.tenantId
                );

                this._authService.logout(false);
                window.location.href = targetUrl;
            });
    }

    delegatedImpersonate(
        userDelegationId: number,
        tenantId?: number
    ): void {

        const input = new DelegatedImpersonateInput();
        input.userDelegationId = userDelegationId;

        this._accountService.delegatedImpersonate(input)
            .subscribe((result: ImpersonateOutput) => {

                const targetUrl = this.getImpersonationUrl(
                    result.impersonationToken,
                    tenantId,
                    userDelegationId
                );

                this._authService.logout(false);
                window.location.href = targetUrl;
            });
    }

    backToImpersonator(): void {

        this._accountService.backToImpersonator()
            .subscribe((result: ImpersonateOutput) => {

                const tenantId = abp.session.impersonatorTenantId;

                const targetUrl = this.getImpersonationUrl(
                    result.impersonationToken,
                    tenantId
                );

                this._authService.logout(false);
                window.location.href = targetUrl;
            });
    }
}